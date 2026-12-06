package realtime

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"

	"lqz/api/internal/auth"
	"lqz/api/internal/httpx"
)

// Handler serves GET /api/ws.
type Handler struct {
	Hub            *Hub
	Sessions       *auth.Sessions
	AllowedOrigins []string // the website and the agent dashboard
	LogErr         func(*http.Request, error)
}

var pongFrame = []byte(`{"type":"pong"}`)

func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// Browsers always send Origin on WebSocket handshakes; a foreign or missing one is a
	// cross-site WebSocket hijacking attempt. That attack rides on the ambient cookie, so a
	// handshake authenticated only by a bearer header (the apps; a browser WebSocket cannot
	// send one) is exempt. React Native on Android adds its own Origin, so it can't be required
	// to be missing either.
	if o := r.Header.Get("Origin"); !auth.BearerOnly(r) && (o == "" || !slices.Contains(h.AllowedOrigins, o)) {
		slog.Warn("websocket origin rejected", "id", httpx.GetRequestID(r.Context()), "origin", o, "allowed", h.AllowedOrigins)
		httpx.WriteError(w, r, httpx.ErrForbidden, h.LogErr)
		return
	}
	sess, err := h.Sessions.Lookup(r.Context(), auth.SessionToken(r))
	if err != nil {
		if !errors.Is(err, auth.ErrNoSession) {
			httpx.WriteError(w, r, err, h.LogErr)
			return
		}
		httpx.WriteError(w, r, httpx.ErrUnauthorized, h.LogErr)
		return
	}
	cl := newClient(sess.User.ID, sess.ID, sess.User.IsAgent(), h.Hub.QueueSize)
	cl.name = sess.User.Name
	if !h.Hub.register(cl) {
		httpx.WriteError(w, r, &httpx.Error{Status: http.StatusServiceUnavailable, Code: httpx.CodeInternal,
			Message: "Server is restarting. Please reconnect."}, h.LogErr)
		return
	}
	defer h.Hub.unregister(cl)

	// Origin was checked above against PUBLIC_URL/ADMIN_URL where it applies (the dev proxy
	// changes Host, so the library's Host-based check does not apply).
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{InsecureSkipVerify: true})
	if err != nil {
		return
	}
	conn.SetReadLimit(4096)
	ctx, cancel := context.WithCancel(context.WithoutCancel(r.Context()))
	defer cancel()
	go h.closeAtExpiry(ctx, cl, sess.ExpiresAt)
	h.Hub.serve(ctx, conn, cl)
}

// closeAtExpiry closes the socket with 1008 when its session ends. At the session's expiry
// time it asks the database again: a sliding (mobile) session renewed meanwhile keeps the
// socket and the timer moves to the new expiry. Revocation (logout) closes sockets directly
// through Hub.CloseSession.
func (h *Handler) closeAtExpiry(ctx context.Context, cl *client, at time.Time) {
	for {
		t := time.NewTimer(time.Until(at))
		select {
		case <-ctx.Done():
			t.Stop()
			return
		case <-cl.done:
			t.Stop()
			return
		case <-t.C:
		}
		next, err := h.Sessions.ExpiresAt(ctx, cl.sessionID)
		switch {
		case errors.Is(err, auth.ErrNoSession):
			cl.kick(websocket.StatusPolicyViolation, "session expired")
			return
		case err != nil:
			if ctx.Err() != nil {
				return
			}
			slog.Warn("websocket session check failed", "session", cl.sessionID, "err", err)
			next = time.Now().Add(sessionRecheck)
		case !next.After(time.Now()):
			// The database clock is behind ours: ask again shortly instead of spinning.
			next = time.Now().Add(time.Second)
		}
		at = next
	}
}

// sessionRecheck is how long to wait before asking again after a failed session check.
const sessionRecheck = 30 * time.Second

// serve runs one connection: a reader (client frames: ping → pong, typing), a pinger (keepalive and
// idle detection) and the writer (this goroutine). It returns when the connection ends.
func (h *Hub) serve(parent context.Context, conn *websocket.Conn, cl *client) {
	ctx, cancel := context.WithCancel(parent)
	defer cancel()
	var lastActive atomic.Int64
	lastActive.Store(time.Now().UnixNano())
	readerDone := make(chan struct{})

	go func() {
		defer close(readerDone)
		for {
			typ, data, err := conn.Read(ctx)
			if err != nil {
				return
			}
			lastActive.Store(time.Now().UnixNano())
			if typ != websocket.MessageText {
				continue
			}
			var in struct {
				Type string `json:"type"`
			}
			if json.Unmarshal(data, &in) != nil {
				continue
			}
			switch in.Type {
			case "ping":
				cl.enqueue(pongFrame)
			case "typing":
				h.typing(ctx, cl, data)
			}
		}
	}()

	go func() {
		t := time.NewTicker(h.PingInterval)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
			}
			pctx, pcancel := context.WithTimeout(ctx, h.WriteTimeout)
			if conn.Ping(pctx) == nil {
				lastActive.Store(time.Now().UnixNano())
			}
			pcancel()
			if time.Since(time.Unix(0, lastActive.Load())) > h.IdleTimeout {
				cl.kickWith(websocket.StatusPolicyViolation, "idle timeout", true)
				return
			}
		}
	}()

	for {
		select {
		case b := <-cl.send:
			wctx, wcancel := context.WithTimeout(ctx, h.WriteTimeout)
			err := conn.Write(wctx, websocket.MessageText, b)
			wcancel()
			if err != nil {
				conn.CloseNow()
				return
			}
		case <-cl.done:
			if cl.abrupt {
				conn.CloseNow()
				return
			}
			// Close performs the close handshake (bounded internally by the library).
			_ = conn.Close(cl.closeCode, cl.closeReason)
			return
		case <-readerDone:
			conn.CloseNow()
			return
		}
	}
}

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
	// cross-site WebSocket hijacking attempt.
	if o := r.Header.Get("Origin"); o == "" || !slices.Contains(h.AllowedOrigins, o) {
		slog.Warn("websocket origin rejected", "id", httpx.GetRequestID(r.Context()), "origin", o, "allowed", h.AllowedOrigins)
		httpx.WriteError(w, r, httpx.ErrForbidden, h.LogErr)
		return
	}
	var token string
	if c, err := r.Cookie(auth.CookieName); err == nil {
		token = c.Value
	}
	sess, err := h.Sessions.Lookup(r.Context(), token)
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

	// Origin was checked above against PUBLIC_URL/ADMIN_URL (the dev proxy changes Host, so the
	// library's Host-based check does not apply).
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{InsecureSkipVerify: true})
	if err != nil {
		return
	}
	conn.SetReadLimit(4096)
	h.Hub.serve(context.WithoutCancel(r.Context()), conn, cl)
}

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

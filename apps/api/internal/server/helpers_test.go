package server

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/coder/websocket"

	"lqz/api/internal/chat"
	"lqz/api/internal/config"
	"lqz/api/internal/testutil"
	"lqz/api/internal/users"
)

const testOrigin = "http://localhost:3000"

type env struct {
	t   *testing.T
	app *App
	srv *httptest.Server
}

func newEnv(t *testing.T, mutate ...func(*config.Config)) *env {
	t.Helper()
	pool := testutil.DB(t)
	cfg := &config.Config{
		DatabaseURL: "unused", Addr: ":0", PublicURL: testOrigin, DevLogin: true,
		AgentEmails: []string{"agent@lqz.test"}, SessionTTL: time.Hour, LogFormat: "text",
	}
	for _, m := range mutate {
		m(cfg)
	}
	app := NewApp(cfg, pool, testutil.Logger())
	srv := httptest.NewServer(app.Handler())
	t.Cleanup(func() {
		app.Hub.Close()
		srv.Close()
	})
	return &env{t: t, app: app, srv: srv}
}

type client struct {
	e    *env
	hc   *http.Client
	jar  *cookiejar.Jar
	user users.User
}

func (e *env) anon() *client {
	jar, _ := cookiejar.New(nil)
	return &client{e: e, jar: jar, hc: &http.Client{Jar: jar, Timeout: 10 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

// login signs in through dev login and returns an authenticated client.
func (e *env) login(email, name string) *client {
	e.t.Helper()
	c := e.anon()
	var out struct{ User users.User }
	if st := c.call("POST", "/api/auth/dev-login", map[string]string{"email": email, "name": name}, &out); st != 200 {
		e.t.Fatalf("dev login %s: status %d", email, st)
	}
	c.user = out.User
	return c
}

// request performs a request with the website's Origin and returns status and body.
func (c *client) request(method, path string, body any, hdr map[string]string) (*http.Response, []byte) {
	c.e.t.Helper()
	var rd io.Reader
	switch b := body.(type) {
	case nil:
	case string:
		rd = strings.NewReader(b)
	default:
		buf, _ := json.Marshal(b)
		rd = bytes.NewReader(buf)
	}
	req, err := http.NewRequest(method, c.e.srv.URL+path, rd)
	if err != nil {
		c.e.t.Fatal(err)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if method != "GET" {
		req.Header.Set("Origin", testOrigin)
	}
	for k, v := range hdr {
		if v == "" {
			req.Header.Del(k)
		} else {
			req.Header.Set(k, v)
		}
	}
	resp, err := c.hc.Do(req)
	if err != nil {
		c.e.t.Fatal(err)
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(resp.Body)
	return resp, data
}

// call is request + JSON decoding of the response into out (if non-nil).
func (c *client) call(method, path string, body, out any) int {
	c.e.t.Helper()
	resp, data := c.request(method, path, body, nil)
	if out != nil && len(data) > 0 {
		if err := json.Unmarshal(data, out); err != nil {
			c.e.t.Fatalf("%s %s: decode %q: %v", method, path, data, err)
		}
	}
	return resp.StatusCode
}

// errCode calls and returns status and the error code from the envelope.
func (c *client) errCode(method, path string, body any) (int, string) {
	c.e.t.Helper()
	var out struct {
		Error struct{ Code, Message string }
	}
	st := c.call(method, path, body, &out)
	return st, out.Error.Code
}

var clientSeq atomic.Int64

func newClientID() string {
	return fmt.Sprintf("00000000-0000-4000-8000-%012d", clientSeq.Add(1))
}

func (c *client) send(path, body string) (int, chat.Message) {
	c.e.t.Helper()
	var out struct{ Message chat.Message }
	st := c.call("POST", path, map[string]string{"body": body, "clientId": newClientID()}, &out)
	return st, out.Message
}

type page struct {
	Messages []chat.Message
	HasMore  bool
}

func (c *client) page(path string) page {
	c.e.t.Helper()
	var p page
	if st := c.call("GET", path, nil, &p); st != 200 {
		c.e.t.Fatalf("GET %s: %d", path, st)
	}
	return p
}

func (c *client) conversation() chat.Conversation {
	c.e.t.Helper()
	var out struct{ Conversation chat.Conversation }
	if st := c.call("GET", "/api/chat/conversation", nil, &out); st != 200 {
		c.e.t.Fatalf("conversation: %d", st)
	}
	return out.Conversation
}

// dial opens the WebSocket as this client.
func (c *client) dial(origin string) (*websocket.Conn, *http.Response, error) {
	u, _ := url.Parse(c.e.srv.URL)
	hdr := http.Header{}
	if origin != "" {
		hdr.Set("Origin", origin)
	}
	var parts []string
	for _, ck := range c.jar.Cookies(u) {
		parts = append(parts, ck.Name+"="+ck.Value)
	}
	if len(parts) > 0 {
		hdr.Set("Cookie", strings.Join(parts, "; "))
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return websocket.Dial(ctx, "ws"+strings.TrimPrefix(c.e.srv.URL, "http")+"/api/ws", &websocket.DialOptions{HTTPHeader: hdr})
}

func (c *client) mustDial() *websocket.Conn {
	c.e.t.Helper()
	conn, _, err := c.dial(testOrigin)
	if err != nil {
		c.e.t.Fatalf("dial: %v", err)
	}
	// The handler registers the socket with the hub before completing the handshake, so no
	// event published after Dial returns can be missed.
	c.e.t.Cleanup(func() { conn.CloseNow() })
	return conn
}

type wsEvent struct {
	Type    string
	Message *chat.Message
}

func readEvent(t *testing.T, conn *websocket.Conn, timeout time.Duration) (wsEvent, error) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	_, data, err := conn.Read(ctx)
	if err != nil {
		return wsEvent{}, err
	}
	var ev wsEvent
	if err := json.Unmarshal(data, &ev); err != nil {
		t.Fatalf("event %q: %v", data, err)
	}
	return ev, nil
}

func waitFor(t *testing.T, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for !cond() {
		if time.Now().After(deadline) {
			t.Fatal("condition not met in time")
		}
		time.Sleep(5 * time.Millisecond)
	}
}

package server

import (
	"context"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	"lqz/api/internal/auth"
	"lqz/api/internal/config"
)

// Bearer sessions for the mobile apps (docs/api/chat-v1.md "Auth", phase 9 step 4).

// cookieToken returns the session token in c's cookie jar (the same kind of token an app
// sends as a bearer header).
func (c *client) cookieToken() string {
	c.e.t.Helper()
	u, _ := url.Parse(c.e.srv.URL)
	for _, ck := range c.jar.Cookies(u) {
		if ck.Name == auth.CookieName {
			return ck.Value
		}
	}
	c.e.t.Fatal("no session cookie")
	return ""
}

// mobile returns a client without cookies that authenticates with an app session's bearer token.
func (e *env) mobile(email, name string) (*client, string) {
	e.t.Helper()
	web := e.login(email, name) // creates the user
	token, err := e.app.Sessions.CreateMobile(context.Background(), web.user.ID, "Test phone")
	if err != nil {
		e.t.Fatal(err)
	}
	c := e.anon()
	c.user = web.user
	return c, token
}

func bearer(token string) map[string]string {
	return map[string]string{"Authorization": "Bearer " + token, "Origin": ""}
}

func TestBearerAuth(t *testing.T) {
	e := newEnv(t)
	app, token := e.mobile("phone@example.com", "Phone")

	// GET with the bearer header and no cookie.
	resp, data := app.request("GET", "/api/me", nil, bearer(token))
	if resp.StatusCode != 200 || !strings.Contains(string(data), app.user.ID) {
		t.Fatalf("/me with bearer: %d %s", resp.StatusCode, data)
	}
	// The scheme is case-insensitive.
	if resp, _ := app.request("GET", "/api/me", nil, map[string]string{"Authorization": "bearer " + token}); resp.StatusCode != 200 {
		t.Fatalf("lowercase scheme: %d", resp.StatusCode)
	}
	for name, hdr := range map[string]string{
		"wrong token":  "Bearer nope",
		"empty token":  "Bearer ",
		"other scheme": "Basic " + token,
	} {
		if resp, _ := app.request("GET", "/api/me", nil, map[string]string{"Authorization": hdr}); resp.StatusCode != 401 {
			t.Errorf("%s: %d, want 401", name, resp.StatusCode)
		}
	}

	// A bad bearer token is 401 even with a valid cookie: no fallback.
	web := e.login("web@example.com", "Web")
	if resp, _ := web.request("GET", "/api/me", nil, map[string]string{"Authorization": "Bearer nope"}); resp.StatusCode != 401 {
		t.Fatalf("bad bearer + good cookie: %d, want 401", resp.StatusCode)
	}

	// Roles still apply: a customer's bearer token can't use agent endpoints.
	if resp, _ := app.request("GET", "/api/agent/conversations", nil, bearer(token)); resp.StatusCode != 403 {
		t.Fatalf("customer bearer on agent endpoint: %d", resp.StatusCode)
	}
}

func TestBearerCSRF(t *testing.T) {
	e := newEnv(t)
	app, token := e.mobile("csrf-phone@example.com", "P")
	send := func(c *client, hdr map[string]string) int {
		resp, _ := c.request("POST", customerMsgs, map[string]string{"body": "hi", "clientId": newClientID()}, hdr)
		return resp.StatusCode
	}

	// Bearer only (no cookie): Origin is not checked, whatever it is.
	for name, origin := range map[string]string{"no origin": "", "foreign": "https://evil.com", "app": "http://localhost:8080"} {
		hdr := bearer(token)
		hdr["Origin"] = origin
		if st := send(app, hdr); st != 201 {
			t.Errorf("bearer, %s: %d, want 201", name, st)
		}
	}

	// A request that also carries the cookie is still checked.
	web := e.login("csrf-web@example.com", "W")
	webToken := web.cookieToken()
	if st := send(web, map[string]string{"Authorization": "Bearer " + webToken, "Origin": "https://evil.com"}); st != 403 {
		t.Errorf("bearer + cookie, foreign origin: %d, want 403", st)
	}
	if st := send(web, map[string]string{"Authorization": "Bearer " + webToken, "Origin": ""}); st != 403 {
		t.Errorf("bearer + cookie, no origin: %d, want 403", st)
	}
	// Another scheme is not a bearer: the normal check applies.
	if st := send(app, map[string]string{"Authorization": "Basic " + token, "Origin": "https://evil.com"}); st != 403 {
		t.Errorf("basic scheme, foreign origin: %d, want 403", st)
	}
	// Cookie requests are unchanged.
	if st := send(web, map[string]string{"Origin": "https://evil.com"}); st != 403 {
		t.Errorf("cookie, foreign origin: %d, want 403", st)
	}
	if st := send(web, nil); st != 201 {
		t.Errorf("cookie, own origin: %d, want 201", st)
	}
}

func TestBearerLogout(t *testing.T) {
	e := newEnv(t)
	app, token := e.mobile("bye-phone@example.com", "B")
	conn, _, err := app.dialWith(bearer(token))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()

	if resp, _ := app.request("POST", "/api/auth/logout", nil, bearer(token)); resp.StatusCode != 204 {
		t.Fatalf("logout: %d", resp.StatusCode)
	}
	if resp, _ := app.request("GET", "/api/me", nil, bearer(token)); resp.StatusCode != 401 {
		t.Fatalf("/me after logout: %d", resp.StatusCode)
	}
	if _, err := readEvent(t, conn, 5*time.Second); websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Fatalf("socket after logout: %v", err)
	}
}

// dialWith opens the WebSocket with exactly the given headers ("" values are left out); the
// client's cookies are not sent.
func (c *client) dialWith(hdr map[string]string) (*websocket.Conn, *http.Response, error) {
	h := http.Header{}
	for k, v := range hdr {
		if v != "" {
			h.Set(k, v)
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return websocket.Dial(ctx, "ws"+strings.TrimPrefix(c.e.srv.URL, "http")+"/api/ws", &websocket.DialOptions{HTTPHeader: h})
}

func TestWebSocketBearer(t *testing.T) {
	e := newEnv(t)
	app, token := e.mobile("ws-phone@example.com", "W")

	for name, origin := range map[string]string{
		"no origin": "",
		// React Native on Android sends an Origin derived from the socket URL.
		"rn default": "http://localhost:8080",
	} {
		hdr := bearer(token)
		hdr["Origin"] = origin
		conn, resp, err := app.dialWith(hdr)
		if err != nil {
			t.Fatalf("%s: %v (resp %v)", name, err, resp)
		}
		conn.CloseNow()
	}
	if _, resp, err := app.dialWith(bearer("nope")); err == nil || resp == nil || resp.StatusCode != 401 {
		t.Fatalf("bad bearer: err=%v resp=%v", err, resp)
	}

	// Events reach a bearer socket.
	conn, _, err := app.dialWith(bearer(token))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	resp, _ := app.request("POST", customerMsgs, map[string]string{"body": "from the phone", "clientId": newClientID()}, bearer(token))
	if resp.StatusCode != 201 {
		t.Fatalf("send: %d", resp.StatusCode)
	}
	for {
		ev, err := readEvent(t, conn, 3*time.Second)
		if err != nil {
			t.Fatalf("waiting for message: %v", err)
		}
		if ev.Type == "message.created" {
			if ev.Message.Body != "from the phone" {
				t.Fatalf("event: %+v", ev.Message)
			}
			break
		}
	}

	// A cookie socket still needs the right Origin, even with a bearer header added.
	web := e.login("ws-web@example.com", "Web")
	cookie := auth.CookieName + "=" + web.cookieToken()
	if _, resp, err := web.dialWith(map[string]string{"Cookie": cookie, "Authorization": "Bearer " + token}); err == nil || resp == nil || resp.StatusCode != 403 {
		t.Fatalf("cookie + bearer, no origin: err=%v resp=%v", err, resp)
	}
	if _, resp, err := web.dialWith(map[string]string{"Cookie": cookie, "Origin": "https://evil.com"}); err == nil || resp == nil || resp.StatusCode != 403 {
		t.Fatalf("cookie, foreign origin: err=%v resp=%v", err, resp)
	}
}

func TestMobileSessionSlides(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	app, token := e.mobile("slide@example.com", "S")
	webUser := e.login("noslide@example.com", "N")
	webToken := webUser.cookieToken()

	// Both sessions were last used long ago and end soon.
	if _, err := e.app.Pool.Exec(ctx, `UPDATE sessions SET last_seen_at = now() - interval '5 minutes',
		expires_at = now() + interval '10 minutes'`); err != nil {
		t.Fatal(err)
	}
	if resp, _ := app.request("GET", "/api/me", nil, bearer(token)); resp.StatusCode != 200 {
		t.Fatalf("/me: %d", resp.StatusCode)
	}
	if _, err := e.app.Sessions.Lookup(ctx, webToken); err != nil {
		t.Fatal(err)
	}
	// The mobile session now ends a full TTL (1 h) from now; the web one did not move.
	if n := count(t, e, `SELECT count(*) FROM sessions WHERE client = 'mobile'
		AND expires_at > now() + interval '55 minutes' AND last_seen_at > now() - interval '1 minute'`); n != 1 {
		t.Fatalf("mobile session did not slide")
	}
	if n := count(t, e, `SELECT count(*) FROM sessions WHERE client = 'web' AND user_id = $1
		AND expires_at < now() + interval '11 minutes' AND last_seen_at > now() - interval '1 minute'`, webUser.user.ID); n != 1 {
		t.Fatalf("web session: want touched but not extended")
	}
}

func TestDeviceName(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	u := e.login("device@example.com", "D").user
	for in, want := range map[string]string{
		"  Pixel 9\n":            "Pixel 9",
		"":                       "",
		"\t \x00":                "",
		strings.Repeat("é", 150): strings.Repeat("é", auth.MaxDeviceName),
	} {
		if _, err := e.app.Sessions.CreateMobile(ctx, u.ID, in); err != nil {
			t.Fatalf("%q: %v", in, err)
		}
		var got *string
		if err := e.app.Pool.QueryRow(ctx, `SELECT device_name FROM sessions
			WHERE client = 'mobile' ORDER BY created_at DESC LIMIT 1`).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if (want == "" && got != nil) || (want != "" && (got == nil || *got != want)) {
			t.Errorf("%q: stored %v, want %q", in, got, want)
		}
	}
}

func TestSocketClosedWhenSessionExpires(t *testing.T) {
	e := newEnv(t, func(c *config.Config) { c.SessionTTL = 800 * time.Millisecond })
	web := e.login("expire@example.com", "E")
	conn := web.mustDial()
	if _, err := readEvent(t, conn, 5*time.Second); websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Fatalf("socket after expiry: %v", err)
	}
	if st, _ := web.errCode("GET", "/api/me", nil); st != 401 {
		t.Fatalf("/me after expiry: %d", st)
	}
}

func TestSocketKeptWhenMobileSessionRenewed(t *testing.T) {
	e := newEnv(t, func(c *config.Config) { c.SessionTTL = 800 * time.Millisecond })
	app, token := e.mobile("renew@example.com", "R")
	conn, _, err := app.dialWith(bearer(token))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	// The session is renewed (as an API call would slide it) before the socket's timer fires.
	if _, err := e.app.Pool.Exec(context.Background(),
		`UPDATE sessions SET expires_at = now() + interval '1 hour' WHERE client = 'mobile'`); err != nil {
		t.Fatal(err)
	}
	time.Sleep(1500 * time.Millisecond)
	if n := e.app.Hub.Count(); n != 1 {
		t.Fatalf("sockets = %d, want the renewed one kept", n)
	}
	if err := conn.Write(context.Background(), websocket.MessageText, []byte(`{"type":"ping"}`)); err != nil {
		t.Fatal(err)
	}
	for {
		ev, err := readEvent(t, conn, 3*time.Second)
		if err != nil {
			t.Fatalf("socket closed: %v", err)
		}
		if ev.Type == "pong" {
			break
		}
	}
}

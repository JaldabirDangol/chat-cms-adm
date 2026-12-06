package server

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	"lqz/api/internal/auth"
	"lqz/api/internal/config"
	"lqz/api/internal/users"
)

// Phase 9 step 9: team-app token login, signed-in devices, sign-out on password change.

func init() { auth.FingerprintIterations = 1000 } // fast tests; production uses 600k

func passwordEnv(t *testing.T, mutate ...func(*config.Config)) *env {
	return newEnv(t, append([]func(*config.Config){func(c *config.Config) {
		c.AgentLoginEmail, c.AgentLoginPassword = "team@lqz.test", "correct horse"
		c.AgentEmails = append(c.AgentEmails, "team@lqz.test")
	}}, mutate...)...)
}

func passwordToken(t *testing.T, c *client, device string) (int, string, users.User, string) {
	t.Helper()
	return passwordTokenWith(t, c, device, "correct horse")
}

func passwordTokenWith(t *testing.T, c *client, device, password string) (int, string, users.User, string) {
	t.Helper()
	var out struct {
		Token string
		User  users.User
	}
	resp, data := c.request("POST", "/api/auth/password", map[string]string{"email": "team@lqz.test",
		"password": password, "client": "mobile", "deviceName": device}, appHeaders())
	_ = json.Unmarshal(data, &out)
	return resp.StatusCode, out.Token, out.User, resp.Header.Get("Set-Cookie")
}

func TestPasswordLoginMobile(t *testing.T) {
	e := passwordEnv(t)
	st, token, u, cookie := passwordToken(t, e.anon(), "Team phone")
	if st != 200 || token == "" || u.Role != "agent" || cookie != "" {
		t.Fatalf("token login: %d %q %+v cookie=%q", st, token, u, cookie)
	}
	app := e.anon()
	if resp, _ := app.request("GET", "/api/agent/conversations", nil, bearer(token)); resp.StatusCode != 200 {
		t.Fatalf("agent endpoint with token: %d", resp.StatusCode)
	}
	// Wrong password: same 401 as the cookie login; bad client: 422.
	resp, _ := app.request("POST", "/api/auth/password", map[string]string{"email": "team@lqz.test",
		"password": "nope", "client": "mobile"}, appHeaders())
	if resp.StatusCode != 401 {
		t.Fatalf("wrong password: %d", resp.StatusCode)
	}
	if st, _ := e.anon().errCode("POST", "/api/auth/password", map[string]string{"email": "team@lqz.test",
		"password": "correct horse", "client": "fridge"}); st != 422 {
		t.Fatalf("bad client: %d", st)
	}
	// Shares the rate limit with the cookie login (10 / min per IP; 3 used above).
	var last int
	for range 10 {
		last, _, _, _ = passwordToken(t, e.anon(), "x")
	}
	if last != 429 {
		t.Fatalf("rate limit: %d", last)
	}
}

type deviceList struct {
	Sessions []auth.DeviceSession
}

func TestSignedInDevices(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	web := e.login("devices@example.com", "D")
	other := e.login("other@example.com", "O")
	phone, _ := e.app.Sessions.CreateMobile(ctx, web.user.ID, "Pixel")

	var list deviceList
	if st := web.call("GET", "/api/me/sessions", nil, &list); st != 200 || len(list.Sessions) != 2 {
		t.Fatalf("list: %d %+v", st, list)
	}
	var phoneID, webID string
	for _, s := range list.Sessions {
		switch {
		case s.Client == "mobile" && s.DeviceName != nil && *s.DeviceName == "Pixel" && !s.Current:
			phoneID = s.ID
		case s.Client == "web" && s.Current:
			webID = s.ID
		}
	}
	if phoneID == "" || webID == "" {
		t.Fatalf("sessions: %+v", list.Sessions)
	}
	// Someone else's session, unknown and malformed ids: 404.
	var others deviceList
	other.call("GET", "/api/me/sessions", nil, &others)
	for _, id := range []string{others.Sessions[0].ID, "00000000-0000-4000-8000-000000000000", "nope"} {
		if st, _ := web.errCode("POST", "/api/me/sessions/"+id+"/revoke", nil); st != 404 {
			t.Errorf("revoke %s: %d", id, st)
		}
	}
	// Revoking the phone signs it out and closes its socket.
	conn, _, err := web.dialWith(bearer(phone))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	if resp, _ := web.request("POST", "/api/me/sessions/"+phoneID+"/revoke", nil, nil); resp.StatusCode != 204 {
		t.Fatalf("revoke phone: %d", resp.StatusCode)
	}
	if resp, _ := e.anon().request("GET", "/api/me", nil, bearer(phone)); resp.StatusCode != 401 {
		t.Fatalf("phone after revoke: %d", resp.StatusCode)
	}
	for {
		if _, err := readEvent(t, conn, 5*time.Second); err != nil {
			if websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
				t.Fatalf("phone socket: %v", err)
			}
			break
		}
	}
	if st, _ := web.errCode("POST", "/api/me/sessions/"+phoneID+"/revoke", nil); st != 404 {
		t.Fatalf("revoke twice: %d", st)
	}
	// Revoking the current session works like logout.
	resp, _ := web.request("POST", "/api/me/sessions/"+webID+"/revoke", nil, nil)
	if resp.StatusCode != 204 || !strings.Contains(resp.Header.Get("Set-Cookie"), auth.CookieName+"=;") {
		t.Fatalf("revoke current: %d %q", resp.StatusCode, resp.Header.Get("Set-Cookie"))
	}
	if st, _ := web.errCode("GET", "/api/me", nil); st != 401 {
		t.Fatalf("after revoking current: %d", st)
	}
	// The other user is untouched.
	if st, _ := other.errCode("GET", "/api/me", nil); st != 200 {
		t.Fatalf("other user: %d", st)
	}
	// CSRF still applies to the cookie request.
	if st, _ := other.errCode("POST", "/api/me/sessions/"+others.Sessions[0].ID+"/revoke", nil); st == 403 {
		t.Fatal("own-origin revoke rejected")
	}
}

func TestPasswordChangeSignsOut(t *testing.T) {
	e := passwordEnv(t)
	ctx := context.Background()

	// First start: stores the fingerprint, revokes nothing.
	_, token, _, _ := passwordToken(t, e.anon(), "Phone A")
	if err := e.app.SyncAgentLogin(ctx); err != nil {
		t.Fatal(err)
	}
	if resp, _ := e.anon().request("GET", "/api/me", nil, bearer(token)); resp.StatusCode != 200 {
		t.Fatalf("first sync signed out: %d", resp.StatusCode)
	}
	// Restart with the same login: nothing changes; the stored value is not the password.
	if err := e.app.SyncAgentLogin(ctx); err != nil {
		t.Fatal(err)
	}
	if n := count(t, e, `SELECT count(*) FROM agent_login_fingerprint WHERE fingerprint LIKE 'pbkdf2-sha256$%'
		AND position('correct horse' in fingerprint) = 0`); n != 1 {
		t.Fatal("fingerprint not stored safely")
	}
	if resp, _ := e.anon().request("GET", "/api/me", nil, bearer(token)); resp.StatusCode != 200 {
		t.Fatalf("same password signed out: %d", resp.StatusCode)
	}
	// Another agent (Google allowlist) and a customer must not be affected.
	boss := e.login("agent@lqz.test", "Boss")
	cust := e.login("keep@example.com", "Keep")

	conn, _, err := e.anon().dialWith(bearer(token))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	// The password changes: every session of the agent login is revoked, sockets closed.
	e.app.Cfg.AgentLoginPassword = "new battery staple"
	if err := e.app.SyncAgentLogin(ctx); err != nil {
		t.Fatal(err)
	}
	if resp, _ := e.anon().request("GET", "/api/me", nil, bearer(token)); resp.StatusCode != 401 {
		t.Fatalf("old phone after password change: %d", resp.StatusCode)
	}
	for {
		if _, err := readEvent(t, conn, 5*time.Second); err != nil {
			if websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
				t.Fatalf("socket: %v", err)
			}
			break
		}
	}
	for name, c := range map[string]*client{"google agent": boss, "customer": cust} {
		if st, _ := c.errCode("GET", "/api/me", nil); st != 200 {
			t.Errorf("%s signed out: %d", name, st)
		}
	}
	// New password works; turning password login off signs it out too.
	_, token2, _, _ := passwordTokenWith(t, e.anon(), "Phone B", "new battery staple")
	if token2 == "" {
		t.Fatal("login with the new password failed")
	}
	e.app.Cfg.AgentLoginEmail, e.app.Cfg.AgentLoginPassword = "", ""
	if err := e.app.SyncAgentLogin(ctx); err != nil {
		t.Fatal(err)
	}
	if resp, _ := e.anon().request("GET", "/api/me", nil, bearer(token2)); resp.StatusCode != 401 {
		t.Fatalf("after password login turned off: %d", resp.StatusCode)
	}
	if n := count(t, e, `SELECT count(*) FROM agent_login_fingerprint`); n != 0 {
		t.Fatal("fingerprint kept after password login was turned off")
	}
}

func TestFingerprint(t *testing.T) {
	f := auth.Fingerprint("a@b.c", "pw")
	if !auth.FingerprintMatches(f, "a@b.c", "pw") {
		t.Fatal("own fingerprint does not match")
	}
	if f == auth.Fingerprint("a@b.c", "pw") {
		t.Fatal("no salt")
	}
	for name, ok := range map[string]bool{
		"other password": auth.FingerprintMatches(f, "a@b.c", "pW"),
		"other email":    auth.FingerprintMatches(f, "x@b.c", "pw"),
		"garbage":        auth.FingerprintMatches("nope", "a@b.c", "pw"),
		"huge iter":      auth.FingerprintMatches("pbkdf2-sha256$99999999$s$h", "a@b.c", "pw"),
	} {
		if ok {
			t.Errorf("%s matched", name)
		}
	}
}

// appHeaders are what a native app sends: no Origin, the X-Client header.
func appHeaders() map[string]string {
	return map[string]string{"Origin": "", "X-Client": "lqz-mobile/1.0.0 (android)"}
}

func TestAppRequestCSRF(t *testing.T) {
	e := passwordEnv(t)
	login := map[string]string{"email": "team@lqz.test", "password": "correct horse", "client": "mobile"}
	// Without Origin and without X-Client: rejected like any cross-site request.
	if resp, _ := e.anon().request("POST", "/api/auth/password", login, map[string]string{"Origin": ""}); resp.StatusCode != 403 {
		t.Fatalf("no origin, no X-Client: %d", resp.StatusCode)
	}
	// Another X-Client value is not an app.
	if resp, _ := e.anon().request("POST", "/api/auth/password", login,
		map[string]string{"Origin": "", "X-Client": "curl/8"}); resp.StatusCode != 403 {
		t.Fatalf("other X-Client: %d", resp.StatusCode)
	}
	// With a session cookie the header does not help: still checked.
	web := e.login("cookie@example.com", "C")
	hdr := appHeaders()
	hdr["Origin"] = "https://evil.com"
	resp, _ := web.request("POST", customerMsgs, map[string]string{"body": "x", "clientId": newClientID()}, hdr)
	if resp.StatusCode != 403 {
		t.Fatalf("cookie + X-Client, foreign origin: %d", resp.StatusCode)
	}
	if n := count(t, e, `SELECT count(*) FROM messages`); n != 0 {
		t.Fatal("rejected request wrote")
	}
}

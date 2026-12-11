package server

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"

	"lqz/api/internal/auth"
	"lqz/api/internal/config"
	"lqz/api/internal/users"
)

// Phase 9 step 5: mobile sign-in handoff, app config, account deletion.

const testVerifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk-plus-some-more-chars"

// fakeGoogle is a token endpoint that returns an unsigned ID token for email/sub. The
// returned function sets the nonce the next token carries (from the start redirect).
func fakeGoogle(t *testing.T, e *env, email, sub string) func(nonce string) {
	t.Helper()
	var (
		mu    sync.Mutex
		nonce string
	)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		if r.Form.Get("code") != "good-code" {
			http.Error(w, `{"error":"invalid_grant"}`, 400)
			return
		}
		mu.Lock()
		defer mu.Unlock()
		b, _ := json.Marshal(map[string]any{"iss": "https://accounts.google.com", "aud": "cid", "sub": sub,
			"email": email, "email_verified": true, "name": "Phone User", "nonce": nonce,
			"exp": time.Now().Add(time.Hour).Unix(), "iat": time.Now().Unix()})
		enc := base64.RawURLEncoding.EncodeToString
		_ = json.NewEncoder(w).Encode(map[string]string{"id_token": enc([]byte(`{"alg":"RS256"}`)) + "." + enc(b) + ".sig"})
	}))
	t.Cleanup(srv.Close)
	e.app.Google.TokenURL = srv.URL
	return func(n string) { mu.Lock(); nonce = n; mu.Unlock() }
}

func googleEnv(t *testing.T) *env {
	return newEnv(t, func(c *config.Config) { c.GoogleClientID, c.GoogleClientSecret = "cid", "secret" })
}

// mobileSignIn runs start + callback as the app's auth session would, and returns the
// callback's redirect.
func mobileSignIn(t *testing.T, c *client, setNonce func(string), challenge string) *url.URL {
	t.Helper()
	resp, _ := c.request("GET", "/api/auth/google/start?app=mobile&challenge="+url.QueryEscape(challenge), nil, nil)
	if resp.StatusCode != 302 {
		t.Fatalf("start: %d", resp.StatusCode)
	}
	loc, _ := url.Parse(resp.Header.Get("Location"))
	if loc.Query().Get("redirect_uri") != testOrigin+"/api/auth/google/callback" {
		t.Fatalf("mobile must use the website's callback: %s", loc)
	}
	setNonce(loc.Query().Get("nonce"))
	resp, _ = c.request("GET", "/api/auth/google/callback?state="+url.QueryEscape(loc.Query().Get("state"))+"&code=good-code", nil, nil)
	if resp.StatusCode != 302 {
		t.Fatalf("callback: %d", resp.StatusCode)
	}
	for _, ck := range resp.Cookies() {
		if ck.Name == auth.CookieName && ck.MaxAge >= 0 {
			t.Fatal("mobile callback must not set a session cookie")
		}
	}
	back, _ := url.Parse(resp.Header.Get("Location"))
	return back
}

func exchange(c *client, code, verifier string) (int, string, users.User, http.Header) {
	var out struct {
		Token string
		User  users.User
	}
	resp, data := c.request("POST", "/api/auth/mobile/exchange",
		map[string]string{"code": code, "verifier": verifier, "deviceName": "Oppo"}, map[string]string{"Origin": ""})
	_ = json.Unmarshal(data, &out)
	return resp.StatusCode, out.Token, out.User, resp.Header
}

func TestMobileGoogleHandoff(t *testing.T) {
	e := googleEnv(t)
	setNonce := fakeGoogle(t, e, "phone@gmail.com", "sub-phone")
	app := e.anon()

	back := mobileSignIn(t, app, setNonce, auth.S256(testVerifier))
	code := back.Query().Get("code")
	if back.Scheme != "lqzone" || back.Host != "auth" || code == "" {
		t.Fatalf("redirect into the app: %s", back)
	}
	st, token, u, hdr := exchange(e.anon(), code, testVerifier)
	if st != 200 || token == "" || u.Email != "phone@gmail.com" || u.Role != "customer" {
		t.Fatalf("exchange: %d %q %+v", st, token, u)
	}
	if hdr.Get("Set-Cookie") != "" {
		t.Fatal("exchange must not set a cookie")
	}
	if n := count(t, e, `SELECT count(*) FROM sessions WHERE client = 'mobile' AND device_name = 'Oppo'`); n != 1 {
		t.Fatal("mobile session not stored")
	}
	if resp, _ := app.request("GET", "/api/me", nil, bearer(token)); resp.StatusCode != 200 {
		t.Fatalf("token works: %d", resp.StatusCode)
	}
	// Single use.
	if st, _, _, _ := exchange(e.anon(), code, testVerifier); st != 401 {
		t.Fatalf("second exchange: %d", st)
	}
}

func TestMobileHandoffRejects(t *testing.T) {
	e := googleEnv(t)
	fakeGoogle(t, e, "phone2@gmail.com", "sub-phone2")
	ctx := context.Background()
	u := e.login("phone2@gmail.com", "P").user

	// Wrong verifier: 401, and the code is used up by that attempt.
	code, _ := e.app.Handoffs.Create(ctx, u.ID, auth.S256(testVerifier))
	if st, _, _, _ := exchange(e.anon(), code, strings.Repeat("a", 43)); st != 401 {
		t.Fatalf("wrong verifier: %d", st)
	}
	if st, _, _, _ := exchange(e.anon(), code, testVerifier); st != 401 {
		t.Fatalf("code reused after a wrong verifier: %d", st)
	}
	// Expired.
	e.app.Handoffs.Now = func() time.Time { return time.Now().Add(-2 * auth.HandoffTTL) }
	old, _ := e.app.Handoffs.Create(ctx, u.ID, auth.S256(testVerifier))
	e.app.Handoffs.Now = time.Now
	if st, _, _, _ := exchange(e.anon(), old, testVerifier); st != 401 {
		t.Fatalf("expired code: %d", st)
	}
	// Unknown code; malformed verifier.
	if st, _, _, _ := exchange(e.anon(), "nope", testVerifier); st != 401 {
		t.Fatalf("unknown code: %d", st)
	}
	for _, v := range []string{"", "short", strings.Repeat("a", 129), strings.Repeat("a", 42) + "!"} {
		if st, _, _, _ := exchange(e.anon(), "x", v); st != 422 {
			t.Errorf("verifier %q: %d", v, st)
		}
	}
	// Start without a valid challenge.
	for _, c := range []string{"", "abc", strings.Repeat("!", 43)} {
		if st, _ := e.anon().errCode("GET", "/api/auth/google/start?app=mobile&challenge="+url.QueryEscape(c), nil); st != 422 {
			t.Errorf("challenge %q: %d", c, st)
		}
	}
	// A failed Google step returns to the app with an error.
	c := e.anon()
	resp, _ := c.request("GET", "/api/auth/google/start?app=mobile&challenge="+auth.S256(testVerifier), nil, nil)
	loc, _ := url.Parse(resp.Header.Get("Location"))
	resp, _ = c.request("GET", "/api/auth/google/callback?state=wrong&code=good-code", nil, nil)
	if resp.Header.Get("Location") != "lqzone://auth?error=1" {
		t.Fatalf("failed mobile sign-in: %s (state %s)", resp.Header.Get("Location"), loc.Query().Get("state"))
	}
	// Rate limit: 10 exchanges a minute per IP.
	var last int
	for range 12 {
		last, _, _, _ = exchange(e.anon(), "nope", testVerifier)
	}
	if last != 429 {
		t.Fatalf("exchange rate limit: %d", last)
	}
}

func TestDevLoginMobile(t *testing.T) {
	e := newEnv(t)
	c := e.anon()
	var out struct {
		Token string
		User  users.User
	}
	resp, data := c.request("POST", "/api/auth/dev-login",
		map[string]string{"email": "devphone@example.com", "name": "Dev", "client": "mobile", "deviceName": "Emulator"}, nil)
	_ = json.Unmarshal(data, &out)
	if resp.StatusCode != 200 || out.Token == "" || resp.Header.Get("Set-Cookie") != "" {
		t.Fatalf("dev mobile login: %d %s", resp.StatusCode, data)
	}
	if resp, _ := c.request("GET", "/api/me", nil, bearer(out.Token)); resp.StatusCode != 200 {
		t.Fatalf("token: %d", resp.StatusCode)
	}
	if st, _ := c.errCode("POST", "/api/auth/dev-login", map[string]string{"email": "x@example.com", "name": "X", "client": "tv"}); st != 422 {
		t.Fatalf("bad client: %d", st)
	}
	// Off when DEV_LOGIN is off.
	off := newEnv(t, func(c *config.Config) { c.DevLogin = false })
	if st, _ := off.anon().errCode("POST", "/api/auth/dev-login", map[string]string{"email": "y@example.com", "name": "Y", "client": "mobile"}); st != 404 {
		t.Fatalf("dev login off: %d", st)
	}
}

func TestAppConfig(t *testing.T) {
	e := newEnv(t, func(c *config.Config) { c.MobileMinVersionCustomer, c.MobileMinVersionTeam = "1.2.0", "0.0.0" })
	resp, data := e.anon().request("GET", "/api/app/config", nil, nil)
	if resp.StatusCode != 200 || resp.Header.Get("Cache-Control") != "public, max-age=300" ||
		!strings.Contains(string(data), `"minVersion":{"customer":"1.2.0","team":"0.0.0"}`) ||
		!strings.Contains(string(data), `"download":{"customer":null}`) {
		t.Fatalf("app config: %d %s", resp.StatusCode, data)
	}
}

// The owner's minimum in Mino raises the env floor; the customer APK link comes along.
func TestAppConfigFromMino(t *testing.T) {
	mino := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `{"data":{"customerApk":{"url":"https://cdn.example/c.apk",`+
			`"mime":"application/vnd.android.package-archive"},"customerVersion":"1.4.0",`+
			`"customerMinVersion":"1.3.0","teamVersion":"1.0.0","teamMinVersion":"9.0.0"}}`)
	}))
	t.Cleanup(mino.Close)
	e := newEnv(t, func(c *config.Config) {
		c.MobileMinVersionCustomer, c.MobileMinVersionTeam = "1.0.0", "0.5.0"
		c.MinoURL, c.MinoSite, c.MinoToken = mino.URL, "lqz", "tok"
	})
	_, data := e.anon().request("GET", "/api/app/config", nil, nil)
	if !strings.Contains(string(data), `"minVersion":{"customer":"1.3.0","team":"0.5.0"}`) ||
		!strings.Contains(string(data), `"download":{"customer":"https://cdn.example/c.apk"}`) {
		t.Fatalf("app config: %s", data)
	}
}

func TestAccountDeletion(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	gone := e.login("gone@example.com", "Gone")
	stay := e.login("stay@example.com", "Stay")
	agent := e.login("agent@lqz.test", "Agent")

	// Gone has a conversation with an attachment from each side, an unsent upload, an
	// avatar, a mobile session with a socket, and a pending handoff code.
	conv := gone.conversation()
	goneFile := uploadPNG(t, gone)
	if st, _, code := gone.sendWith(customerMsgs, "mine", goneFile); st != 201 {
		t.Fatalf("customer send: %d %s", st, code)
	}
	agentFile := uploadPNG(t, agent)
	if st, _, code := agent.sendWith(agentMsgs(conv.ID), "reply", agentFile); st != 201 {
		t.Fatalf("agent send: %d %s", st, code)
	}
	unsent := uploadPNG(t, gone)
	if st, _, code := gone.avatarUpload(pngFile(t)); st != 200 {
		t.Fatalf("avatar: %d %s", st, code)
	}
	var avatarID string
	_ = e.app.Pool.QueryRow(ctx, `SELECT avatar_file_id FROM users WHERE id = $1`, gone.user.ID).Scan(&avatarID)
	token, _ := e.app.Sessions.CreateMobile(ctx, gone.user.ID, "Phone")
	_, _ = e.app.Handoffs.Create(ctx, gone.user.ID, auth.S256(testVerifier))
	phone, _, err := gone.dialWith(bearer(token))
	if err != nil {
		t.Fatal(err)
	}
	defer phone.CloseNow()
	agentWS := agent.listen()
	stay.send(customerMsgs, "still here")

	// Validation and roles.
	for _, body := range []any{map[string]any{}, map[string]any{"confirm": false}, map[string]any{"confirm": "true"}} {
		if st, _ := gone.errCode("POST", "/api/me/delete", body); st != 422 {
			t.Errorf("confirm %v: %d", body, st)
		}
	}
	if st, _ := agent.errCode("POST", "/api/me/delete", map[string]any{"confirm": true}); st != 403 {
		t.Fatalf("agent delete: %d", st)
	}
	if st, _ := e.anon().errCode("POST", "/api/me/delete", map[string]any{"confirm": true}); st != 401 {
		t.Fatalf("anonymous delete: %d", st)
	}

	resp, _ := gone.request("POST", "/api/me/delete", map[string]any{"confirm": true}, nil)
	if resp.StatusCode != 204 {
		t.Fatalf("delete: %d", resp.StatusCode)
	}
	// Everything of Gone is gone; Stay is untouched.
	for sql, want := range map[string]int{
		`SELECT count(*) FROM users WHERE id = $1`:                  0,
		`SELECT count(*) FROM sessions WHERE user_id = $1`:          0,
		`SELECT count(*) FROM conversations WHERE customer_id = $1`: 0,
		`SELECT count(*) FROM auth_handoffs WHERE user_id = $1`:     0,
		`SELECT count(*) FROM attachments WHERE uploader_id = $1`:   0,
		`SELECT count(*) FROM messages WHERE sender_id = $1`:        0,
		`SELECT count(*) FROM messages m JOIN conversations c ON c.id = m.conversation_id
			WHERE c.customer_id <> $1`: 1,
	} {
		if n := count(t, e, sql, gone.user.ID); n != want {
			t.Errorf("%s = %d, want %d", sql, n, want)
		}
	}
	if n := count(t, e, `SELECT count(*) FROM attachments WHERE id = $1`, agentFile); n != 0 {
		t.Error("agent's attachment in the deleted conversation remains")
	}
	for _, id := range []string{goneFile, agentFile, unsent, avatarID} {
		if rc, err := e.app.Store.Open(id); err == nil {
			rc.Close()
			t.Errorf("file %s still stored", id)
		}
	}
	// The cookie and the phone are signed out; the phone's socket is closed.
	if st, _ := gone.errCode("GET", "/api/me", nil); st != 401 {
		t.Errorf("cookie after delete: %d", st)
	}
	if resp, _ := e.anon().request("GET", "/api/me", nil, bearer(token)); resp.StatusCode != 401 {
		t.Errorf("token after delete: %d", resp.StatusCode)
	}
	for {
		// Events queued before the close (presence, …) come first.
		if _, err := readEvent(t, phone, 5*time.Second); err != nil {
			if websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
				t.Errorf("phone socket: %v", err)
			}
			break
		}
	}
	// Agents are told.
	if ev := readType(t, agentWS, "conversation.deleted"); ev.ConversationID != conv.ID {
		t.Errorf("event: %+v", ev)
	}
}

func uploadPNG(t *testing.T, c *client) string {
	t.Helper()
	st, a, code := c.upload("p.png", pngFile(t))
	if st != 201 {
		t.Fatalf("upload: %d %s", st, code)
	}
	return a.ID
}

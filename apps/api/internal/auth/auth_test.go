package auth

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

func TestSafeRedirect(t *testing.T) {
	ok := []string{"/chat", "/", "/chat?x=1#y", "/a/b"}
	bad := []string{"", "//evil.com", "https://evil.com", "http://evil.com/chat", "/\\evil.com", "\\\\evil.com",
		"evil.com", "javascript:alert(1)", "/\t/evil.com", "///evil.com", "/chat\n"}
	for _, s := range ok {
		if got := SafeRedirect(s); got != s {
			t.Errorf("SafeRedirect(%q) = %q, want unchanged", s, got)
		}
	}
	for _, s := range bad {
		if got := SafeRedirect(s); got != DefaultRedirect {
			t.Errorf("SafeRedirect(%q) = %q, want %q", s, got, DefaultRedirect)
		}
		if got := SafeRedirectFor(AppAdmin, s); got != "/" {
			t.Errorf("SafeRedirectFor(admin, %q) = %q, want /", s, got)
		}
	}
	if AuthErrorRedirect(AppAdmin) != "/?auth_error=1" || AuthErrorRedirect(AppWeb) != "/chat?auth_error=1" {
		t.Error("auth error redirects")
	}
}

func TestSameOrigin(t *testing.T) {
	const pub = "http://localhost:3000"
	mk := func(origin, site string) *http.Request {
		r := httptest.NewRequest("POST", "/api/x", nil)
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		if site != "" {
			r.Header.Set("Sec-Fetch-Site", site)
		}
		return r
	}
	allowed := []string{pub, "http://127.0.0.1:3001"}
	if !SameOrigin(mk(pub, ""), allowed) || !SameOrigin(mk("http://127.0.0.1:3001", ""), allowed) ||
		!SameOrigin(mk("", "same-origin"), allowed) {
		t.Error("same-origin request rejected")
	}
	if SameOrigin(mk("https://evil.com", ""), allowed) || SameOrigin(mk("", ""), allowed) ||
		SameOrigin(mk("", "cross-site"), allowed) || SameOrigin(mk("https://evil.com", "same-origin"), allowed) ||
		SameOrigin(mk("http://127.0.0.1:3000", ""), allowed) {
		t.Error("cross-origin request accepted")
	}
}

func validClaims(now time.Time) *Claims {
	return &Claims{Iss: "https://accounts.google.com", Aud: json.RawMessage(`"client-1"`), Sub: "123",
		Exp: now.Add(time.Hour).Unix(), Iat: now.Unix(), Nonce: "n1", Email: "a@example.com",
		EmailVerified: json.RawMessage(`true`)}
}

func TestClaimsValidate(t *testing.T) {
	now := time.Now()
	if err := validClaims(now).Validate("client-1", "n1", now); err != nil {
		t.Fatalf("valid claims rejected: %v", err)
	}
	c := validClaims(now)
	c.Iss = "accounts.google.com"
	if err := c.Validate("client-1", "n1", now); err != nil {
		t.Fatalf("bare issuer rejected: %v", err)
	}
	c = validClaims(now)
	c.Aud, c.Azp = json.RawMessage(`["other","client-1"]`), "client-1"
	if err := c.Validate("client-1", "n1", now); err != nil {
		t.Fatalf("multi-audience with azp rejected: %v", err)
	}
	c = validClaims(now)
	c.EmailVerified = json.RawMessage(`"true"`)
	if err := c.Validate("client-1", "n1", now); err != nil {
		t.Fatalf("string email_verified rejected: %v", err)
	}

	bad := map[string]func(*Claims){
		"issuer":           func(c *Claims) { c.Iss = "https://evil.com" },
		"audience":         func(c *Claims) { c.Aud = json.RawMessage(`"client-2"`) },
		"no audience":      func(c *Claims) { c.Aud = nil },
		"multi aud no azp": func(c *Claims) { c.Aud = json.RawMessage(`["client-1","other"]`) },
		"expired":          func(c *Claims) { c.Exp = now.Add(-10 * time.Minute).Unix() },
		"no exp":           func(c *Claims) { c.Exp = 0 },
		"future iat":       func(c *Claims) { c.Iat = now.Add(time.Hour).Unix() },
		"nonce":            func(c *Claims) { c.Nonce = "other" },
		"empty nonce":      func(c *Claims) { c.Nonce = "" },
		"unverified":       func(c *Claims) { c.EmailVerified = json.RawMessage(`false`) },
		"missing verified": func(c *Claims) { c.EmailVerified = nil },
		"no email":         func(c *Claims) { c.Email = "" },
		"no sub":           func(c *Claims) { c.Sub = "" },
	}
	for name, mutate := range bad {
		c := validClaims(now)
		mutate(c)
		if err := c.Validate("client-1", "n1", now); err == nil {
			t.Errorf("%s: invalid claims accepted", name)
		}
	}
	if err := validClaims(now).Validate("client-1", "", now); err == nil {
		t.Error("empty expected nonce accepted")
	}
}

func fakeIDToken(t *testing.T, c *Claims) string {
	t.Helper()
	b, err := json.Marshal(c)
	if err != nil {
		t.Fatal(err)
	}
	enc := base64.RawURLEncoding.EncodeToString
	return enc([]byte(`{"alg":"RS256"}`)) + "." + enc(b) + "." + enc([]byte("sig"))
}

func TestParseIDToken(t *testing.T) {
	now := time.Now()
	tok := fakeIDToken(t, validClaims(now))
	c, err := ParseIDToken(tok, "client-1", "n1", now)
	if err != nil || c.Sub != "123" {
		t.Fatalf("parse: %v %+v", err, c)
	}
	for _, bad := range []string{"", "a.b", "a.!!!.c", "a." + base64.RawURLEncoding.EncodeToString([]byte("nope")) + ".c"} {
		if _, err := ParseIDToken(bad, "client-1", "n1", now); err == nil {
			t.Errorf("ParseIDToken(%q) accepted", bad)
		}
	}
}

func TestFlowRoundTripAndAuthURL(t *testing.T) {
	f := NewFlow(AppWeb, "//evil.com")
	if f.Redirect != DefaultRedirect {
		t.Fatalf("unsafe redirect kept: %q", f.Redirect)
	}
	if a := NewFlow(AppAdmin, "https://evil.com"); a.Redirect != "/" || a.App != AppAdmin {
		t.Fatalf("admin flow: %+v", a)
	}
	// Cookies from before ?app= existed decode as web; unknown apps are rejected.
	legacy := Flow{State: "s", Verifier: "v", Nonce: "n", Redirect: "/chat"}
	if d, err := DecodeFlow(legacy.Encode()); err != nil || d.App != AppWeb {
		t.Fatalf("legacy flow: %v %+v", err, d)
	}
	legacy.App = "evil"
	if _, err := DecodeFlow(legacy.Encode()); err == nil {
		t.Fatal("unknown app accepted")
	}
	g, err := DecodeFlow(f.Encode())
	if err != nil || g != f {
		t.Fatalf("round trip: %v %+v", err, g)
	}
	if !f.CheckState(f.State) || f.CheckState("x") || f.CheckState("") {
		t.Fatal("state check wrong")
	}
	if _, err := DecodeFlow("garbage!"); err == nil {
		t.Fatal("garbage flow accepted")
	}
	gg := &Google{ClientID: "client-1", RedirectURIs: map[string]string{
		AppWeb: "http://localhost:3000/api/auth/google/callback", AppAdmin: "http://127.0.0.1:3001/api/auth/google/callback"}}
	if u, _ := url.Parse(gg.AuthCodeURL(NewFlow(AppAdmin, "/"))); u.Query().Get("redirect_uri") != "http://127.0.0.1:3001/api/auth/google/callback" {
		t.Fatalf("admin redirect_uri: %s", u)
	}
	u, err := url.Parse(gg.AuthCodeURL(f))
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	if q.Get("redirect_uri") != "http://localhost:3000/api/auth/google/callback" {
		t.Fatalf("web redirect_uri: %s", u)
	}
	sum := sha256.Sum256([]byte(f.Verifier))
	if q.Get("code_challenge") != base64.RawURLEncoding.EncodeToString(sum[:]) || q.Get("code_challenge_method") != "S256" ||
		q.Get("state") != f.State || q.Get("nonce") != f.Nonce || q.Get("client_id") != "client-1" ||
		!strings.Contains(q.Get("scope"), "openid") || q.Get("response_type") != "code" {
		t.Fatalf("bad auth url: %s", u)
	}
}

func TestExchange(t *testing.T) {
	now := time.Now()
	f := NewFlow(AppWeb, "/chat")
	claims := validClaims(now)
	claims.Nonce = f.Nonce
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		if r.Form.Get("code") != "good" || r.Form.Get("code_verifier") != f.Verifier || r.Form.Get("client_secret") != "secret" ||
			r.Form.Get("grant_type") != "authorization_code" {
			http.Error(w, `{"error":"invalid_grant"}`, http.StatusBadRequest)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"id_token": fakeIDToken(t, claims), "access_token": "x"})
	}))
	defer ts.Close()
	g := &Google{ClientID: "client-1", ClientSecret: "secret", TokenURL: ts.URL}
	c, err := g.Exchange(t.Context(), "good", f)
	if err != nil || c.Email != "a@example.com" {
		t.Fatalf("exchange: %v", err)
	}
	if _, err := g.Exchange(t.Context(), "bad", f); err == nil {
		t.Fatal("bad code accepted")
	}
	other := f
	other.Nonce = "different"
	if _, err := g.Exchange(t.Context(), "good", other); err == nil {
		t.Fatal("nonce mismatch accepted")
	}
}

func TestLimiter(t *testing.T) {
	l := NewLimiter(2, time.Minute)
	now := time.Now()
	l.now = func() time.Time { return now }
	if ok, _ := l.Allow("k"); !ok {
		t.Fatal()
	}
	if ok, _ := l.Allow("k"); !ok {
		t.Fatal()
	}
	if ok, _ := l.Allow("k"); ok {
		t.Fatal("third allowed")
	}
	now = now.Add(2 * time.Minute)
	if ok, _ := l.Allow("k"); !ok {
		t.Fatal("not reset after window")
	}
}

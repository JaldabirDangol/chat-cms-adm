package auth

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Google endpoints (https://accounts.google.com/.well-known/openid-configuration).
const (
	GoogleAuthURL  = "https://accounts.google.com/o/oauth2/v2/auth"
	GoogleTokenURL = "https://oauth2.googleapis.com/token"
)

// FlowCookieName holds the in-flight OAuth state for one sign-in attempt.
const FlowCookieName = "lqz_oauth"

// FlowTTL bounds how long a sign-in attempt may take.
const FlowTTL = 10 * time.Minute

// Google implements the OpenID Connect authorization-code flow with PKCE (S256), state and
// nonce, using plain net/http.
type Google struct {
	ClientID     string
	ClientSecret string
	// RedirectURIs maps an app (AppWeb, AppAdmin) to its callback URL,
	// ${PUBLIC_URL|ADMIN_URL}/api/auth/google/callback. Both must be registered on the client.
	RedirectURIs map[string]string
	AuthURL      string       // defaults to GoogleAuthURL
	TokenURL     string       // defaults to GoogleTokenURL (overridden in tests)
	HTTPClient   *http.Client // defaults to a client with a 10 s timeout
	Now          func() time.Time
}

// Flow is the per-attempt secret state, stored in a short-lived HttpOnly cookie.
type Flow struct {
	State    string `json:"s"`
	Verifier string `json:"v"`
	Nonce    string `json:"n"`
	Redirect string `json:"r"`
	App      string `json:"a"` // AppWeb, AppAdmin or AppMobile: picks the callback URL and landing pages
	// Challenge is the customer app's PKCE S256 challenge (AppMobile only): the handoff code
	// is bound to it.
	Challenge string `json:"c,omitempty"`
}

// NewFlow creates fresh state, PKCE verifier and nonce for app (AppWeb or AppAdmin).
func NewFlow(app, redirect string) Flow {
	return Flow{State: RandomToken(32), Verifier: RandomToken(48), Nonce: RandomToken(32),
		Redirect: SafeRedirectFor(app, redirect), App: app}
}

// Encode serialises the flow for the cookie.
func (f Flow) Encode() string {
	b, _ := json.Marshal(f)
	return base64.RawURLEncoding.EncodeToString(b)
}

// DecodeFlow parses a cookie value.
func DecodeFlow(v string) (Flow, error) {
	var f Flow
	if len(v) > 2048 {
		return f, errors.New("flow cookie too large")
	}
	b, err := base64.RawURLEncoding.DecodeString(v)
	if err != nil {
		return f, err
	}
	if err := json.Unmarshal(b, &f); err != nil {
		return f, err
	}
	if f.State == "" || f.Verifier == "" || f.Nonce == "" {
		return f, errors.New("incomplete flow cookie")
	}
	if f.App == "" {
		f.App = AppWeb
	}
	if !ValidApp(f.App) {
		return f, errors.New("unknown app in flow cookie")
	}
	if f.App == AppMobile && !ValidChallenge(f.Challenge) {
		return f, errors.New("mobile flow without a valid challenge")
	}
	f.Redirect = SafeRedirectFor(f.App, f.Redirect)
	return f, nil
}

// CheckState compares the state returned by Google with the cookie in constant time.
func (f Flow) CheckState(got string) bool {
	return got != "" && subtle.ConstantTimeCompare([]byte(got), []byte(f.State)) == 1
}

// RedirectURI returns the callback URL registered for app.
func (g *Google) RedirectURI(app string) string { return g.RedirectURIs[app] }

// AuthCodeURL returns the Google authorization URL for flow.
func (g *Google) AuthCodeURL(f Flow) string {
	sum := sha256.Sum256([]byte(f.Verifier))
	v := url.Values{
		"client_id":             {g.ClientID},
		"redirect_uri":          {g.RedirectURI(f.App)},
		"response_type":         {"code"},
		"scope":                 {"openid email profile"},
		"state":                 {f.State},
		"nonce":                 {f.Nonce},
		"code_challenge":        {base64.RawURLEncoding.EncodeToString(sum[:])},
		"code_challenge_method": {"S256"},
		"prompt":                {"select_account"},
	}
	base := g.AuthURL
	if base == "" {
		base = GoogleAuthURL
	}
	return base + "?" + v.Encode()
}

// Claims are the ID token claims we use.
type Claims struct {
	Iss           string          `json:"iss"`
	Aud           json.RawMessage `json:"aud"` // string or array
	Azp           string          `json:"azp"`
	Sub           string          `json:"sub"`
	Exp           int64           `json:"exp"`
	Iat           int64           `json:"iat"`
	Nonce         string          `json:"nonce"`
	Email         string          `json:"email"`
	EmailVerified json.RawMessage `json:"email_verified"` // bool (or "true" in old tokens)
	Name          string          `json:"name"`
	Picture       string          `json:"picture"`
}

// Exchange trades the authorization code for tokens and returns the validated ID token claims.
func (g *Google) Exchange(ctx context.Context, code string, f Flow) (*Claims, error) {
	if code == "" || len(code) > 2048 {
		return nil, errors.New("missing authorization code")
	}
	form := url.Values{
		"code":          {code},
		"client_id":     {g.ClientID},
		"client_secret": {g.ClientSecret},
		"redirect_uri":  {g.RedirectURI(f.App)},
		"grant_type":    {"authorization_code"},
		"code_verifier": {f.Verifier},
	}
	tokenURL := g.TokenURL
	if tokenURL == "" {
		tokenURL = GoogleTokenURL
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	client := g.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("token request: %w", err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("token endpoint returned %d", resp.StatusCode)
	}
	var tok struct {
		IDToken string `json:"id_token"`
	}
	if err := json.Unmarshal(body, &tok); err != nil || tok.IDToken == "" {
		return nil, errors.New("token response has no id_token")
	}
	now := time.Now
	if g.Now != nil {
		now = g.Now
	}
	return ParseIDToken(tok.IDToken, g.ClientID, f.Nonce, now())
}

// ParseIDToken decodes an ID token and validates its claims.
//
// The signature is deliberately NOT verified. The token was received directly from Google's
// token endpoint over TLS in exchange for our authorization code and client secret, so per
// OpenID Connect Core 1.0 §3.1.3.7 (step 6) "the TLS server validation MAY be used to
// validate the issuer in place of checking the token signature". NEVER use this function for
// ID tokens that arrive any other way (e.g. from a browser).
func ParseIDToken(token, clientID, nonce string, now time.Time) (*Claims, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return nil, errors.New("id_token is not a JWT")
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return nil, fmt.Errorf("id_token payload: %w", err)
	}
	var c Claims
	if err := json.Unmarshal(payload, &c); err != nil {
		return nil, fmt.Errorf("id_token payload: %w", err)
	}
	if err := c.Validate(clientID, nonce, now); err != nil {
		return nil, err
	}
	return &c, nil
}

// clockSkew tolerates small clock differences with Google.
const clockSkew = 2 * time.Minute

// Validate checks iss, aud (and azp), exp, iat, nonce, sub, email and email_verified.
func (c *Claims) Validate(clientID, nonce string, now time.Time) error {
	if c.Iss != "https://accounts.google.com" && c.Iss != "accounts.google.com" {
		return fmt.Errorf("invalid issuer %q", c.Iss)
	}
	auds, err := audiences(c.Aud)
	if err != nil {
		return err
	}
	found := false
	for _, a := range auds {
		if a == clientID {
			found = true
		}
	}
	if !found || clientID == "" {
		return errors.New("id_token audience does not match client id")
	}
	if len(auds) > 1 && c.Azp != clientID {
		return errors.New("id_token azp does not match client id")
	}
	if c.Exp == 0 || now.After(time.Unix(c.Exp, 0).Add(clockSkew)) {
		return errors.New("id_token expired")
	}
	if c.Iat != 0 && time.Unix(c.Iat, 0).After(now.Add(clockSkew)) {
		return errors.New("id_token issued in the future")
	}
	if nonce == "" || subtle.ConstantTimeCompare([]byte(c.Nonce), []byte(nonce)) != 1 {
		return errors.New("id_token nonce mismatch")
	}
	if c.Sub == "" || len(c.Sub) > 255 {
		return errors.New("id_token has no subject")
	}
	if c.Email == "" {
		return errors.New("id_token has no email")
	}
	if !emailVerified(c.EmailVerified) {
		return errors.New("google email is not verified")
	}
	return nil
}

func audiences(raw json.RawMessage) ([]string, error) {
	var one string
	if err := json.Unmarshal(raw, &one); err == nil {
		return []string{one}, nil
	}
	var many []string
	if err := json.Unmarshal(raw, &many); err == nil {
		return many, nil
	}
	return nil, errors.New("id_token has no audience")
}

func emailVerified(raw json.RawMessage) bool {
	var b bool
	if err := json.Unmarshal(raw, &b); err == nil {
		return b
	}
	var s string
	return json.Unmarshal(raw, &s) == nil && s == "true"
}

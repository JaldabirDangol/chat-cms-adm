package auth

import (
	"net/http"
	"strings"
)

// Credentials of a request (docs/api/chat-v1.md, "Auth"). Browsers send the session cookie;
// the mobile apps send the same kind of session token as `Authorization: Bearer <token>`.

// BearerToken returns the token of an `Authorization: Bearer` header. ok is false when there
// is no header or it uses another scheme.
func BearerToken(r *http.Request) (token string, ok bool) {
	h := r.Header.Get("Authorization")
	const prefix = "bearer "
	if len(h) < len(prefix) || !strings.EqualFold(h[:len(prefix)], prefix) {
		return "", false
	}
	return strings.TrimSpace(h[len(prefix):]), true
}

// HasSessionCookie reports whether the request carries the session cookie.
func HasSessionCookie(r *http.Request) bool {
	_, err := r.Cookie(CookieName)
	return err == nil
}

// SessionToken returns the request's session token: the bearer token when a Bearer header is
// present (even if empty or invalid: no fallback to the cookie), otherwise the cookie's.
func SessionToken(r *http.Request) string {
	if t, ok := BearerToken(r); ok {
		return t
	}
	if c, err := r.Cookie(CookieName); err == nil {
		return c.Value
	}
	return ""
}

// BearerOnly reports whether the request is authenticated only by a bearer header (no session
// cookie). Browsers never attach such a header by themselves, so the Origin checks against
// CSRF and cross-site WebSocket hijacking do not apply to these requests.
func BearerOnly(r *http.Request) bool {
	_, ok := BearerToken(r)
	return ok && !HasSessionCookie(r)
}

// AppClientPrefix starts the X-Client header the mobile apps send on every request.
const AppClientPrefix = "lqz-mobile/"

// AppRequestWithoutCookie reports whether the request says it comes from one of the apps
// (X-Client: lqz-mobile/…) and carries no session cookie. A foreign web page cannot add a
// custom header without a CORS preflight, which the API never grants, so such a request is not
// a cross-site forgery (docs/api/chat-v1.md, CSRF).
func AppRequestWithoutCookie(r *http.Request) bool {
	return strings.HasPrefix(r.Header.Get("X-Client"), AppClientPrefix) && !HasSessionCookie(r)
}

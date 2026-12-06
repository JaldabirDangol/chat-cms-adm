package auth

import (
	"net/url"
	"strings"
)

// Apps that can start a Google sign-in (?app=). Each has its own callback URL (on its own
// origin) and landing pages.
const (
	AppWeb    = "web"    // customer website, PUBLIC_URL
	AppAdmin  = "admin"  // agent dashboard, ADMIN_URL
	AppMobile = "mobile" // customer app: website's callback, then a handoff code (handoff.go)
)

// ValidApp reports whether app is AppWeb, AppAdmin or AppMobile.
func ValidApp(app string) bool { return app == AppWeb || app == AppAdmin || app == AppMobile }

// DefaultRedirect is where website users land after signing in when no valid redirect is given.
const DefaultRedirect = "/chat"

// DefaultRedirectFor returns the landing page after sign-in for app.
func DefaultRedirectFor(app string) string {
	if app == AppAdmin {
		return "/"
	}
	return DefaultRedirect
}

// AuthErrorRedirect is where a failed sign-in for app lands.
func AuthErrorRedirect(app string) string {
	switch app {
	case AppAdmin:
		return "/?auth_error=1"
	case AppMobile:
		return MobileCallbackURL + "?error=1"
	}
	return "/chat?auth_error=1"
}

// SafeRedirect is SafeRedirectFor(AppWeb, raw).
func SafeRedirect(raw string) string { return SafeRedirectFor(AppWeb, raw) }

// SafeRedirectFor returns raw if it is a same-site relative path ("/..." but not "//..." or
// "/\..."), otherwise app's default landing page. This prevents open redirects after login.
func SafeRedirectFor(app, raw string) string {
	def := DefaultRedirectFor(app)
	if raw == "" || len(raw) > 512 || raw[0] != '/' {
		return def
	}
	if len(raw) > 1 && (raw[1] == '/' || raw[1] == '\\') {
		return def
	}
	// Control characters (tabs/newlines are stripped by browsers, turning "/\t/evil" into "//evil")
	// and backslashes are never needed in our paths.
	for _, c := range raw {
		if c < 0x20 || c == 0x7f || c == '\\' {
			return def
		}
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "" || u.Host != "" || u.User != nil || !strings.HasPrefix(u.Path, "/") {
		return def
	}
	return raw
}

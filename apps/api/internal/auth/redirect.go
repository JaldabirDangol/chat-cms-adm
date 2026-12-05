package auth

import (
	"net/url"
	"strings"
)

// DefaultRedirect is where users land after signing in when no valid redirect is given.
const DefaultRedirect = "/chat"

// SafeRedirect returns raw if it is a same-site relative path ("/..." but not "//..." or
// "/\..."), otherwise DefaultRedirect. This prevents open redirects after login.
func SafeRedirect(raw string) string {
	if raw == "" || len(raw) > 512 || raw[0] != '/' {
		return DefaultRedirect
	}
	if len(raw) > 1 && (raw[1] == '/' || raw[1] == '\\') {
		return DefaultRedirect
	}
	// Control characters (tabs/newlines are stripped by browsers, turning "/\t/evil" into "//evil")
	// and backslashes are never needed in our paths.
	for _, c := range raw {
		if c < 0x20 || c == 0x7f || c == '\\' {
			return DefaultRedirect
		}
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "" || u.Host != "" || u.User != nil || !strings.HasPrefix(u.Path, "/") {
		return DefaultRedirect
	}
	return raw
}

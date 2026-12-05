package auth

import (
	"net/http"
	"slices"
)

// SameOrigin reports whether a state-changing request comes from one of our apps: its Origin
// header is one of allowed (the website and the agent dashboard) or, when a browser omits
// Origin, it marks the request Sec-Fetch-Site: same-origin. A present but different Origin is
// always rejected.
func SameOrigin(r *http.Request, allowed []string) bool {
	if o := r.Header.Get("Origin"); o != "" {
		return slices.Contains(allowed, o)
	}
	return r.Header.Get("Sec-Fetch-Site") == "same-origin"
}

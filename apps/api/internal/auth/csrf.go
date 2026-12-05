package auth

import "net/http"

// SameOrigin reports whether a state-changing request comes from the website: its Origin
// header equals publicOrigin or, when a browser omits Origin, it marks the request
// Sec-Fetch-Site: same-origin. A present but different Origin is always rejected.
func SameOrigin(r *http.Request, publicOrigin string) bool {
	if o := r.Header.Get("Origin"); o != "" {
		return o == publicOrigin
	}
	return r.Header.Get("Sec-Fetch-Site") == "same-origin"
}

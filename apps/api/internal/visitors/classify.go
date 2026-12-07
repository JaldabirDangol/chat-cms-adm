package visitors

import (
	_ "embed"
	"net/url"
	"strings"
	"sync"
)

//go:embed zones.txt
var zonesTxt string

var zoneCountries = sync.OnceValue(func() map[string]string {
	m := make(map[string]string, 600)
	for line := range strings.Lines(zonesTxt) {
		if zone, country, ok := strings.Cut(strings.TrimSpace(line), " "); ok && zone != "#" {
			m[zone] = country
		}
	}
	return m
})

// Country returns the ISO 3166-1 code of the country an IANA time zone belongs to, nil if unknown.
func Country(timezone string) *string {
	if c, ok := zoneCountries()[timezone]; ok {
		return &c
	}
	return nil
}

// Agent is what we keep of a User-Agent header.
type Agent struct {
	Device  string  // mobile | tablet | desktop
	Browser *string // nil: unknown
	OS      *string // nil: unknown
}

// botMarks are lower-case parts of the User-Agents of crawlers, link previews, monitors and scripts.
var botMarks = []string{"bot", "crawl", "spider", "slurp", "headless", "lighthouse", "facebookexternalhit",
	"preview", "monitor", "curl/", "wget/", "python-", "go-http-client", "okhttp", "axios", "node-fetch"}

// IsBot reports whether a User-Agent is a known automated client (or missing).
func IsBot(ua string) bool {
	ua = strings.ToLower(ua)
	// CUBOT is an Android phone brand.
	ua = strings.ReplaceAll(ua, "cubot", "")
	return strings.TrimSpace(ua) == "" || containsAny(ua, botMarks...)
}

type rule struct {
	name  string
	marks []string
}

// Order matters: most browsers also claim to be Chrome and Safari, and apps' built-in
// browsers also name the engine they use.
var browserRules = []rule{
	{"Instagram app", []string{"Instagram"}},
	{"Messenger app", []string{"FBAN/Messenger", "FB_IAB/MESSENGER", "FB_IAB/Orca", "MessengerForiOS"}},
	{"Facebook app", []string{"FBAN/", "FBAV/", "FB_IAB/"}},
	{"TikTok app", []string{"musical_ly", "BytedanceWebview", "TikTok"}},
	{"Edge", []string{"Edg/", "EdgA/", "EdgiOS/"}},
	{"Opera", []string{"OPR/", "OPT/", "Opera"}},
	{"Samsung Internet", []string{"SamsungBrowser/"}},
	{"UC Browser", []string{"UCBrowser/"}},
	{"Firefox", []string{"Firefox/", "FxiOS/"}},
	{"Chrome", []string{"Chrome/", "CriOS/"}},
	{"Safari", []string{"Safari/"}},
}

var osRules = []rule{
	{"iOS", []string{"iPhone", "iPad", "iPod"}},
	{"Android", []string{"Android"}},
	{"Windows", []string{"Windows"}},
	{"ChromeOS", []string{"CrOS"}},
	{"macOS", []string{"Macintosh"}},
	{"Linux", []string{"Linux"}},
}

// ParseAgent derives device, browser and system from a User-Agent header.
func ParseAgent(ua string) Agent {
	a := Agent{Device: "desktop", Browser: match(browserRules, ua), OS: match(osRules, ua)}
	switch {
	case strings.Contains(ua, "iPad"), strings.Contains(ua, "Android") && !strings.Contains(ua, "Mobile"):
		a.Device = "tablet"
	case containsAny(ua, "Mobile", "iPhone", "iPod"):
		a.Device = "mobile"
	}
	return a
}

func match(rules []rule, ua string) *string {
	for _, r := range rules {
		if containsAny(ua, r.marks...) {
			return &r.name
		}
	}
	return nil
}

func containsAny(s string, parts ...string) bool {
	for _, p := range parts {
		if strings.Contains(s, p) {
			return true
		}
	}
	return false
}

// Source returns the site a visitor came from: the referrer's host without www. and the
// mobile and link-redirect prefixes. nil for none, our own site (ownOrigin) and Google sign-in.
func Source(referrer, ownOrigin string) *string {
	u, err := url.Parse(referrer)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return nil
	}
	host := strings.ToLower(u.Hostname())
	if own, err := url.Parse(ownOrigin); err == nil && trimHost(host) == trimHost(strings.ToLower(own.Hostname())) {
		return nil
	}
	if host == "accounts.google.com" || host == "" || len(host) > 253 {
		return nil
	}
	for _, r := range host {
		if (r < 'a' || r > 'z') && (r < '0' || r > '9') && r != '.' && r != '-' {
			return nil
		}
	}
	host = trimHost(host)
	return &host
}

func trimHost(host string) string {
	for _, p := range []string{"www.", "m.", "lm.", "l."} {
		// Keep short names such as m.me whole.
		if rest, ok := strings.CutPrefix(host, p); ok && strings.Contains(rest, ".") {
			return rest
		}
	}
	return host
}

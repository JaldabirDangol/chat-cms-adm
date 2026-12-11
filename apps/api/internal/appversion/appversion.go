// Package appversion decides the oldest app versions still accepted (GET /api/app/config,
// docs/api/chat-v1.md). The owner sets them in Mino's `app-download` single type next to the
// uploaded APKs (docs/api/cms-v1.md); env MOBILE_MIN_VERSION_* is a floor. A Mino minimum
// above that app's uploaded version is ignored, so a typo never forces an update that
// doesn't exist. Mino is read at most once per TTL; when it fails the last good answer stays.
package appversion

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Config is the effective answer for the apps.
type Config struct {
	MinCustomer      string
	MinTeam          string
	CustomerDownload string // "" when there is no customer APK in Mino
}

// Mino is read-only access to the CMS; an empty URL turns Mino off.
type Mino struct {
	URL, Site, Token string
}

// Source combines the env floor with Mino.
type Source struct {
	floorCustomer, floorTeam string
	mino                     Mino
	client                   *http.Client
	log                      *slog.Logger
	ttl                      time.Duration
	now                      func() time.Time

	mu        sync.Mutex
	lastGood  *release
	fetchedAt time.Time
}

// NewSource returns a source; floors must be valid x.y.z (config checks them).
func NewSource(floorCustomer, floorTeam string, mino Mino, log *slog.Logger) *Source {
	return &Source{
		floorCustomer: floorCustomer, floorTeam: floorTeam,
		mino:   Mino{URL: strings.TrimRight(mino.URL, "/"), Site: mino.Site, Token: mino.Token},
		client: &http.Client{Timeout: 3 * time.Second},
		log:    log, ttl: time.Minute, now: time.Now,
	}
}

// release is what Mino says, already checked.
type release struct {
	minCustomer, minTeam, customerDownload string
}

// Get returns the effective config. It never fails: without Mino it is the env floor.
func (s *Source) Get(ctx context.Context) Config {
	r := s.release(ctx)
	return Config{
		MinCustomer:      Max(s.floorCustomer, r.minCustomer),
		MinTeam:          Max(s.floorTeam, r.minTeam),
		CustomerDownload: r.customerDownload,
	}
}

func (s *Source) release(ctx context.Context) release {
	if s.mino.URL == "" {
		return release{}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.lastGood != nil && s.now().Sub(s.fetchedAt) < s.ttl {
		return *s.lastGood
	}
	r, err := s.fetch(ctx)
	s.fetchedAt = s.now() // also on failure: don't ask a failing Mino on every request
	if err != nil {
		s.log.Warn("app versions: Mino read failed, using last good values", "err", err)
		if s.lastGood != nil {
			return *s.lastGood
		}
		return release{}
	}
	s.lastGood = &r
	return r
}

type media struct {
	URL  string `json:"url"`
	Mime string `json:"mime"`
}

type appDownload struct {
	CustomerApk        *media `json:"customerApk"`
	CustomerVersion    string `json:"customerVersion"`
	CustomerMinVersion string `json:"customerMinVersion"`
	TeamVersion        string `json:"teamVersion"`
	TeamMinVersion     string `json:"teamMinVersion"`
}

const apkMime = "application/vnd.android.package-archive"

func (s *Source) fetch(ctx context.Context) (release, error) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
	defer cancel()
	u := fmt.Sprintf("%s/api/%s/app-download?populate=*", s.mino.URL, url.PathEscape(s.mino.Site))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return release{}, err
	}
	req.Header.Set("Authorization", "Bearer "+s.mino.Token)
	req.Header.Set("Accept", "application/json")
	resp, err := s.client.Do(req)
	if err != nil {
		return release{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return release{}, nil // not set up / nothing saved yet: no Mino minimum
	}
	if resp.StatusCode != http.StatusOK {
		return release{}, fmt.Errorf("mino returned %d", resp.StatusCode)
	}
	var body struct {
		Data appDownload `json:"data"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(nil, resp.Body, 1<<20)).Decode(&body); err != nil {
		return release{}, fmt.Errorf("unexpected Mino response: %w", err)
	}
	d := body.Data
	return release{
		minCustomer:      s.checkedMin("customer", d.CustomerMinVersion, d.CustomerVersion),
		minTeam:          s.checkedMin("team", d.TeamMinVersion, d.TeamVersion),
		customerDownload: apkLink(d.CustomerApk),
	}, nil
}

// checkedMin returns the Mino minimum if it is safe to enforce, else "".
func (s *Source) checkedMin(app, min, uploaded string) string {
	min, uploaded = strings.TrimSpace(min), strings.TrimSpace(uploaded)
	if min == "" {
		return ""
	}
	if !Valid(min) {
		s.log.Warn("app versions: ignoring Mino minimum, not x.y.z", "app", app, "min", min)
		return ""
	}
	if !Valid(uploaded) || Compare(min, uploaded) > 0 {
		s.log.Warn("app versions: ignoring Mino minimum above the uploaded version",
			"app", app, "min", min, "uploaded", uploaded)
		return ""
	}
	return min
}

func apkLink(m *media) string {
	if m == nil || m.Mime != apkMime {
		return ""
	}
	u, err := url.Parse(m.URL)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return ""
	}
	return u.String()
}

// parse returns [major, minor, patch] of a strict x.y.z, or ok=false.
func parse(v string) (p [3]int, ok bool) {
	parts := strings.Split(v, ".")
	if len(parts) != 3 {
		return p, false
	}
	for i, s := range parts {
		if s == "" || len(s) > 4 || (len(s) > 1 && s[0] == '0') {
			return p, false
		}
		n, err := strconv.Atoi(s)
		if err != nil || n < 0 || strings.ContainsAny(s, "+-") {
			return p, false
		}
		p[i] = n
	}
	return p, true
}

// Valid reports whether v is a version x.y.z (each part 0–9999, no leading zeros).
func Valid(v string) bool { _, ok := parse(v); return ok }

// Compare returns <0, 0, >0 like strings.Compare; invalid versions count as 0.0.0.
func Compare(a, b string) int {
	pa, _ := parse(a)
	pb, _ := parse(b)
	for i := range 3 {
		if pa[i] != pb[i] {
			return pa[i] - pb[i]
		}
	}
	return 0
}

// Max returns the higher valid version of a and b ("" or invalid counts as lowest).
func Max(a, b string) string {
	if !Valid(b) {
		return a
	}
	if !Valid(a) || Compare(b, a) > 0 {
		return b
	}
	return a
}

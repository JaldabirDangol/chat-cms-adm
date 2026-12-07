// Package visitors records the website's page views and reports who visits and what
// customers text from (docs/api/visitors-v1.md).
package visitors

import (
	"cmp"
	"context"
	"log/slog"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
)

const (
	// DefaultDays is the period when none is asked for.
	DefaultDays = 30
	// KeepMonths is how long page views are kept.
	KeepMonths = 13

	maxPathRunes = 200
	topRows      = 10
)

// Days are the periods the report accepts.
var Days = []int{7, 30, 90}

// Service stores page views and computes the report.
type Service struct {
	pool      *pgxpool.Pool
	ownOrigin string
	log       *slog.Logger
}

// NewService creates a visitors service; ownOrigin is the website's origin (never a source).
func NewService(pool *pgxpool.Pool, ownOrigin string, log *slog.Logger) *Service {
	return &Service{pool: pool, ownOrigin: ownOrigin, log: log}
}

// View is one page view as the website reports it.
type View struct {
	VisitorID string `json:"visitorId"`
	Path      string `json:"path"`
	Timezone  string `json:"timezone"`
	Referrer  string `json:"referrer"`
}

// Record validates and stores a page view. Bots are ignored without an error.
func (s *Service) Record(ctx context.Context, v View, userAgent string) error {
	if !httpx.IsUUID(v.VisitorID) {
		return httpx.Validation("visitorId must be a UUID.")
	}
	path, err := cleanPath(v.Path)
	if err != nil {
		return err
	}
	if IsBot(userAgent) {
		return nil
	}
	a := ParseAgent(userAgent)
	return sqlc.New(s.pool).InsertPageView(ctx, sqlc.InsertPageViewParams{
		VisitorID: strings.ToLower(v.VisitorID), Path: path, Referrer: Source(v.Referrer, s.ownOrigin),
		Country: Country(v.Timezone), Device: a.Device, Browser: a.Browser, Os: a.OS})
}

// cleanPath drops the query and fragment (they can hold personal data) and checks the rest.
func cleanPath(p string) (string, error) {
	if i := strings.IndexAny(p, "?#"); i >= 0 {
		p = p[:i]
	}
	if !strings.HasPrefix(p, "/") || !utf8.ValidString(p) || utf8.RuneCountInString(p) > maxPathRunes ||
		strings.ContainsFunc(p, unicode.IsControl) {
		return "", httpx.Validation("path must start with / and be at most %d characters.", maxPathRunes)
	}
	return p, nil
}

// Slice is one row of a breakdown; a nil name is unknown (for sources: direct).
type Slice struct {
	Name     *string `json:"name"`
	Visitors int     `json:"visitors"`
}

// Day is one local day.
type Day struct {
	Date      string `json:"date"`
	Visitors  int    `json:"visitors"`
	PageViews int    `json:"pageViews"`
}

// Page is one page of the website.
type Page struct {
	Path     string `json:"path"`
	Visitors int    `json:"visitors"`
	Views    int    `json:"views"`
}

// Today compares today with yesterday up to the same time.
type Today struct {
	Visitors         int `json:"visitors"`
	PreviousVisitors int `json:"previousVisitors"`
}

// Client is how much customers texted from one kind of client.
type Client struct {
	Customers int `json:"customers"`
	Messages  int `json:"messages"`
}

// Texting is what customers text from.
type Texting struct {
	Web             Client `json:"web"`
	App             Client `json:"app"`
	BothCustomers   int    `json:"bothCustomers"`
	UnknownMessages int    `json:"unknownMessages"`
}

// Stats is the response of GET /api/agent/visitors.
type Stats struct {
	Timezone         string    `json:"timezone"`
	GeneratedAt      time.Time `json:"generatedAt"`
	Days             int       `json:"days"`
	From             time.Time `json:"from"`
	Today            Today     `json:"today"`
	Visitors         int       `json:"visitors"`
	PreviousVisitors int       `json:"previousVisitors"`
	NewVisitors      int       `json:"newVisitors"`
	PageViews        int       `json:"pageViews"`
	Daily            []Day     `json:"daily"`
	Countries        []Slice   `json:"countries"`
	Devices          []Slice   `json:"devices"`
	Browsers         []Slice   `json:"browsers"`
	Systems          []Slice   `json:"systems"`
	Sources          []Slice   `json:"sources"`
	Pages            []Page    `json:"pages"`
	Texting          Texting   `json:"texting"`
}

// Stats computes the report for the last days local days (today included) in loc.
func (s *Service) Stats(ctx context.Context, loc *time.Location, days int, now time.Time) (Stats, error) {
	if !slices.Contains(Days, days) {
		return Stats{}, httpx.Validation("days must be 7, 30 or 90.")
	}
	q := sqlc.New(s.pool)
	now = now.In(loc)
	end := now.Add(time.Microsecond) // include a view stamped exactly now
	y, m, d := now.Date()
	midnight := func(daysAgo int) time.Time { return time.Date(y, m, d-daysAgo, 0, 0, 0, 0, loc) }
	from := midnight(days - 1)
	out := Stats{Timezone: loc.String(), GeneratedAt: now.UTC(), Days: days, From: from.UTC()}

	starts := make([]time.Time, days)
	out.Daily = make([]Day, days)
	for i := range days {
		starts[i] = midnight(days - 1 - i)
		out.Daily[i].Date = starts[i].Format(time.DateOnly)
	}
	daily, err := q.VisitorsDaily(ctx, sqlc.VisitorsDailyParams{DayStarts: starts, FromAt: from, ToAt: end})
	if err != nil {
		return Stats{}, err
	}
	for _, r := range daily {
		d := &out.Daily[r.Day-1]
		d.Visitors, d.PageViews = int(r.Visitors), int(r.PageViews)
	}
	out.Today.Visitors = out.Daily[days-1].Visitors

	for _, p := range []struct {
		from, to time.Time
		dst      *int
	}{
		{midnight(1), end.AddDate(0, 0, -1), &out.Today.PreviousVisitors},
		{midnight(2*days - 1), end.AddDate(0, 0, -days), &out.PreviousVisitors},
	} {
		n, err := q.CountVisitors(ctx, sqlc.CountVisitorsParams{FromAt: p.from, ToAt: p.to})
		if err != nil {
			return Stats{}, err
		}
		*p.dst = int(n)
	}

	totals, err := q.VisitorTotals(ctx, sqlc.VisitorTotalsParams{FromAt: from, ToAt: end})
	if err != nil {
		return Stats{}, err
	}
	out.Visitors, out.NewVisitors, out.PageViews = int(totals.Visitors), int(totals.NewVisitors), int(totals.PageViews)

	profiles, err := q.VisitorProfiles(ctx, sqlc.VisitorProfilesParams{FromAt: from, ToAt: end})
	if err != nil {
		return Stats{}, err
	}
	out.Countries = breakdown(profiles, func(r sqlc.VisitorProfilesRow) *string { return r.Country })
	out.Devices = breakdown(profiles, func(r sqlc.VisitorProfilesRow) *string { return &r.Device })
	out.Browsers = breakdown(profiles, func(r sqlc.VisitorProfilesRow) *string { return r.Browser })
	out.Systems = breakdown(profiles, func(r sqlc.VisitorProfilesRow) *string { return r.Os })

	sources, err := q.VisitorSources(ctx, sqlc.VisitorSourcesParams{FromAt: from, ToAt: end, RowLimit: topRows})
	if err != nil {
		return Stats{}, err
	}
	out.Sources = make([]Slice, 0, len(sources))
	for _, r := range sources {
		out.Sources = append(out.Sources, Slice{Name: r.Referrer, Visitors: int(r.Visitors)})
	}

	pages, err := q.VisitorPages(ctx, sqlc.VisitorPagesParams{FromAt: from, ToAt: end, RowLimit: topRows})
	if err != nil {
		return Stats{}, err
	}
	out.Pages = make([]Page, 0, len(pages))
	for _, r := range pages {
		out.Pages = append(out.Pages, Page{Path: r.Path, Visitors: int(r.Visitors), Views: int(r.Views)})
	}

	t, err := q.TextingClients(ctx, sqlc.TextingClientsParams{FromAt: from, ToAt: end})
	if err != nil {
		return Stats{}, err
	}
	out.Texting = Texting{
		Web:           Client{Customers: int(t.WebCustomers), Messages: int(t.WebMessages)},
		App:           Client{Customers: int(t.AppCustomers), Messages: int(t.AppMessages)},
		BothCustomers: int(t.BothCustomers), UnknownMessages: int(t.UnknownMessages),
	}
	return out, nil
}

// breakdown sums visitors by one property: most visitors first, then by name, unknown last.
func breakdown(rows []sqlc.VisitorProfilesRow, key func(sqlc.VisitorProfilesRow) *string) []Slice {
	sums := map[string]int{} // "" = unknown
	for _, r := range rows {
		name := ""
		if k := key(r); k != nil {
			name = *k
		}
		sums[name] += int(r.Visitors)
	}
	out := make([]Slice, 0, len(sums))
	for name, n := range sums {
		s := Slice{Visitors: n}
		if name != "" {
			s.Name = &name
		}
		out = append(out, s)
	}
	slices.SortFunc(out, func(a, b Slice) int {
		switch {
		case a.Visitors != b.Visitors:
			return b.Visitors - a.Visitors
		case a.Name == nil:
			return 1
		case b.Name == nil:
			return -1
		}
		return cmp.Compare(*a.Name, *b.Name)
	})
	return out
}

// Purge deletes page views older than KeepMonths and returns how many.
func (s *Service) Purge(ctx context.Context, now time.Time) (int, error) {
	n, err := sqlc.New(s.pool).DeletePageViewsBefore(ctx, now.AddDate(0, -KeepMonths, 0))
	return int(n), err
}

// RunRetention purges old page views now and then every interval until ctx ends.
func (s *Service) RunRetention(ctx context.Context, interval time.Duration) {
	t := time.NewTicker(interval)
	defer t.Stop()
	for {
		if n, err := s.Purge(ctx, time.Now()); err != nil && ctx.Err() == nil {
			s.log.Error("delete old page views", "err", err)
		} else if n > 0 {
			s.log.Info("deleted old page views", "views", n)
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

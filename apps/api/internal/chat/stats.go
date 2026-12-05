package chat

import (
	"context"
	"errors"
	"strings"
	"time"
	_ "time/tzdata" // tz validation must not depend on the host or image having zoneinfo

	"github.com/jackc/pgx/v5/pgconn"

	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
)

// Dashboard stats (docs/api/stats-v1.md). Computed on read; nothing is stored.

// StatsDays is the length of the daily and hourly series, today included.
const StatsDays = 30

// StatsPeriod is one calendar period compared with the previous one up to the same elapsed time.
type StatsPeriod struct {
	From                    time.Time `json:"from"`
	Customers               int       `json:"customers"`
	PreviousCustomers       int       `json:"previousCustomers"`
	NewCustomers            int       `json:"newCustomers"`
	CustomerMessages        int       `json:"customerMessages"`
	TeamMessages            int       `json:"teamMessages"`
	Waits                   int       `json:"waits"`
	Answered                int       `json:"answered"`
	MedianFirstReplySeconds *float64  `json:"medianFirstReplySeconds"`
}

// StatsWaiting is who is waiting for the team right now.
type StatsWaiting struct {
	Conversations int        `json:"conversations"`
	OldestSince   *time.Time `json:"oldestSince"`
}

// StatsDay is one local day of customer activity.
type StatsDay struct {
	Date      string `json:"date"`
	Customers int    `json:"customers"`
	Messages  int    `json:"messages"`
}

// StatsAgent is one agent's activity this week.
type StatsAgent struct {
	ID            string  `json:"id"`
	Name          string  `json:"name"`
	AvatarURL     *string `json:"avatarUrl"`
	Messages      int     `json:"messages"`
	Conversations int     `json:"conversations"`
}

// Stats is the response of GET /api/agent/stats.
type Stats struct {
	Timezone       string       `json:"timezone"`
	GeneratedAt    time.Time    `json:"generatedAt"`
	Today          StatsPeriod  `json:"today"`
	Week           StatsPeriod  `json:"week"`
	Month          StatsPeriod  `json:"month"`
	TotalCustomers int          `json:"totalCustomers"`
	Waiting        StatsWaiting `json:"waiting"`
	Daily          []StatsDay   `json:"daily"`
	Hourly         []int        `json:"hourly"`
	Agents         []StatsAgent `json:"agents"`
}

// StatsLocation validates an IANA time zone name ("" → UTC).
func StatsLocation(tz string) (*time.Location, error) {
	tz = strings.TrimSpace(tz)
	if tz == "" {
		return time.UTC, nil
	}
	// LoadLocation also accepts "Local" and file-ish names; only allow IANA-looking names.
	if len(tz) > 64 || tz == "Local" || strings.ContainsAny(tz, "\\ ") || strings.Contains(tz, "..") || strings.HasPrefix(tz, "/") {
		return nil, httpx.Validation("tz must be an IANA time zone name.")
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return nil, httpx.Validation("tz must be an IANA time zone name.")
	}
	return loc, nil
}

// PeriodStarts returns the starts of today, this week (Monday) and this month in now's zone.
func PeriodStarts(now time.Time) (day, week, month time.Time) {
	y, m, d := now.Date()
	loc := now.Location()
	day = time.Date(y, m, d, 0, 0, 0, 0, loc)
	offset := (int(now.Weekday()) + 6) % 7 // days since Monday
	week = time.Date(y, m, d-offset, 0, 0, 0, 0, loc)
	month = time.Date(y, m, 1, 0, 0, 0, 0, loc)
	return day, week, month
}

// previousStart returns the start of the period before start for the given kind.
func previousStart(start time.Time, kind string) time.Time {
	y, m, d := start.Date()
	switch kind {
	case "week":
		return time.Date(y, m, d-7, 0, 0, 0, 0, start.Location())
	case "month":
		return time.Date(y, m-1, 1, 0, 0, 0, 0, start.Location())
	default:
		return time.Date(y, m, d-1, 0, 0, 0, 0, start.Location())
	}
}

// sameElapsed returns prev + (now - start), clamped to start (a short previous month, a DST day).
func sameElapsed(prev, start, now time.Time) time.Time {
	end := prev.Add(now.Sub(start))
	if end.After(start) {
		return start
	}
	return end
}

// Stats computes the dashboard for the zone loc at time now.
func (s *Service) Stats(ctx context.Context, loc *time.Location, now time.Time) (Stats, error) {
	q := sqlc.New(s.pool)
	now = now.In(loc)
	day, week, month := PeriodStarts(now)
	out := Stats{Timezone: loc.String(), GeneratedAt: now.UTC()}

	end := now.Add(time.Microsecond) // include a message stamped exactly now
	for _, p := range []struct {
		kind  string
		start time.Time
		dst   *StatsPeriod
	}{{"day", day, &out.Today}, {"week", week, &out.Week}, {"month", month, &out.Month}} {
		a, err := q.StatsActivity(ctx, sqlc.StatsActivityParams{FromAt: p.start, ToAt: end})
		if err != nil {
			return Stats{}, err
		}
		prev := previousStart(p.start, p.kind)
		pa, err := q.StatsActivity(ctx, sqlc.StatsActivityParams{FromAt: prev, ToAt: sameElapsed(prev, p.start, end)})
		if err != nil {
			return Stats{}, err
		}
		r, err := q.StatsFirstReplies(ctx, sqlc.StatsFirstRepliesParams{FromAt: p.start, ToAt: end})
		if err != nil {
			return Stats{}, err
		}
		*p.dst = StatsPeriod{
			From: p.start.UTC(), Customers: int(a.Customers), PreviousCustomers: int(pa.Customers),
			NewCustomers: int(a.NewCustomers), CustomerMessages: int(a.CustomerMessages), TeamMessages: int(a.TeamMessages),
			Waits: int(r.Waits), Answered: int(r.Answered),
		}
		if r.MedianSeconds >= 0 {
			v := r.MedianSeconds
			p.dst.MedianFirstReplySeconds = &v
		}
	}

	total, err := q.StatsTotalCustomers(ctx)
	if err != nil {
		return Stats{}, err
	}
	out.TotalCustomers = int(total)

	w, err := q.StatsWaiting(ctx)
	if err != nil {
		return Stats{}, err
	}
	out.Waiting.Conversations = int(w.Conversations)
	if t, ok := w.OldestSince.(time.Time); ok {
		u := t.UTC()
		out.Waiting.OldestSince = &u
	}

	// Last StatsDays local days, today included, zeros filled in.
	y, m, d := day.Date()
	first := time.Date(y, m, d-(StatsDays-1), 0, 0, 0, 0, loc)
	rows, err := q.StatsDaily(ctx, sqlc.StatsDailyParams{Tz: loc.String(), FromAt: first})
	if pgErr := (*pgconn.PgError)(nil); errors.As(err, &pgErr) && pgErr.Code == "22023" {
		// A zone Go knows but PostgreSQL's tz database does not.
		return Stats{}, httpx.Validation("tz must be an IANA time zone name.")
	}
	if err != nil {
		return Stats{}, err
	}
	byDay := make(map[string]sqlc.StatsDailyRow, len(rows))
	for _, r := range rows {
		byDay[r.Day] = r
	}
	out.Daily = make([]StatsDay, 0, StatsDays)
	for i := range StatsDays {
		key := time.Date(y, m, d-(StatsDays-1)+i, 0, 0, 0, 0, loc).Format(time.DateOnly)
		r := byDay[key]
		out.Daily = append(out.Daily, StatsDay{Date: key, Customers: int(r.Customers), Messages: int(r.Messages)})
	}

	hours, err := q.StatsHourly(ctx, sqlc.StatsHourlyParams{Tz: loc.String(), FromAt: first})
	if err != nil {
		return Stats{}, err
	}
	out.Hourly = make([]int, 24)
	for _, h := range hours {
		if h.Hour >= 0 && h.Hour < 24 {
			out.Hourly[h.Hour] = int(h.Messages)
		}
	}

	agents, err := q.StatsAgents(ctx, sqlc.StatsAgentsParams{FromAt: week, ToAt: end})
	if err != nil {
		return Stats{}, err
	}
	out.Agents = make([]StatsAgent, 0, len(agents))
	for _, a := range agents {
		out.Agents = append(out.Agents, StatsAgent{ID: a.ID, Name: a.Name, AvatarURL: a.AvatarUrl,
			Messages: int(a.Messages), Conversations: int(a.Conversations)})
	}
	return out, nil
}

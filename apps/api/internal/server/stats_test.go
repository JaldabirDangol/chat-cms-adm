package server

import (
	"context"
	"slices"
	"strings"
	"testing"
	"time"

	"lqz/api/internal/chat"
	"lqz/api/internal/config"
)

// Tests for docs/api/stats-v1.md.

func TestStatsEndpointAccessAndValidation(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	cust := e.login("cust@example.com", "Cust")

	var s chat.Stats
	if st := agent.call("GET", "/api/agent/stats?tz=Asia/Kathmandu", nil, &s); st != 200 {
		t.Fatalf("stats: %d", st)
	}
	if s.Timezone != "Asia/Kathmandu" || len(s.Daily) != chat.StatsDays || len(s.Hourly) != 24 || s.Agents == nil {
		t.Fatalf("shape: tz=%s daily=%d hourly=%d agents=%v", s.Timezone, len(s.Daily), len(s.Hourly), s.Agents)
	}
	// Chrome still reports Nepal and India by old names, which PostgreSQL images don't know.
	for _, tz := range []string{"Asia/Katmandu", "Asia/Calcutta"} {
		if st := agent.call("GET", "/api/agent/stats?tz="+tz, nil, &s); st != 200 || s.Timezone != tz {
			t.Errorf("old zone name %s: %d %s", tz, st, s.Timezone)
		}
	}
	_, body := agent.request("GET", "/api/agent/stats", nil, nil)
	for _, k := range []string{`"timezone":"UTC"`, `"medianFirstReplySeconds":null`, `"oldestSince":null`} {
		if !strings.Contains(string(body), k) {
			t.Errorf("missing %s in %s", k, body)
		}
	}
	for _, bad := range []string{"Nowhere/City", "Local", "../etc/passwd", "/etc/localtime", strings.Repeat("A", 65)} {
		if st, code := agent.errCode("GET", "/api/agent/stats?tz="+bad, nil); st != 422 || code != "validation" {
			t.Errorf("tz %q: %d %s", bad, st, code)
		}
	}
	if st, code := cust.errCode("GET", "/api/agent/stats", nil); st != 403 || code != "forbidden" {
		t.Errorf("customer: %d %s", st, code)
	}
	if st, _ := e.anon().errCode("GET", "/api/agent/stats", nil); st != 401 {
		t.Errorf("anonymous: %d", st)
	}
}

func TestStatsNumbers(t *testing.T) {
	e := newEnv(t, func(c *config.Config) { c.AgentEmails = append(c.AgentEmails, "agent2@lqz.test") })
	ctx := context.Background()
	loc, _ := time.LoadLocation("Asia/Kathmandu")
	at := func(month time.Month, day, hour, minute int) time.Time {
		return time.Date(2026, month, day, hour, minute, 0, 0, loc)
	}
	now := at(time.March, 18, 15, 0) // a Wednesday

	agent := e.login("agent@lqz.test", "Agent")
	e.login("agent2@lqz.test", "Zed") // an agent with no activity is still listed
	// send posts a message and moves it to when.
	send := func(c *client, path string, when time.Time) {
		t.Helper()
		st, m := c.send(path, "hi")
		if st != 201 {
			t.Fatalf("send: %d", st)
		}
		if _, err := e.app.Pool.Exec(ctx, `UPDATE messages SET created_at = $1 WHERE id = $2`, when, m.ID); err != nil {
			t.Fatal(err)
		}
	}
	a, b, c := e.login("a@example.com", "A"), e.login("b@example.com", "B"), e.login("c@example.com", "C")
	send(a, customerMsgs, at(time.February, 10, 10, 0)) // last month
	aConv := a.conversation().ID
	send(agent, agentMsgs(aConv), at(time.February, 10, 10, 5))
	send(a, customerMsgs, at(time.March, 18, 9, 0)) // today, answered in 10 min
	send(agent, agentMsgs(aConv), at(time.March, 18, 9, 10))
	send(b, customerMsgs, at(time.March, 18, 12, 0)) // new today, still waiting
	send(b, customerMsgs, at(time.March, 18, 12, 1))
	send(c, customerMsgs, at(time.March, 16, 8, 0)) // Monday, answered in 30 min
	cConv := c.conversation().ID
	send(agent, agentMsgs(cConv), at(time.March, 16, 8, 30))
	send(c, customerMsgs, at(time.March, 17, 10, 0)) // yesterday, answered in 2 min
	send(agent, agentMsgs(cConv), at(time.March, 17, 10, 2))

	s, err := e.app.Chat.Stats(ctx, loc, now)
	if err != nil {
		t.Fatal(err)
	}
	median := func(p chat.StatsPeriod) float64 {
		if p.MedianFirstReplySeconds == nil {
			return -1
		}
		return *p.MedianFirstReplySeconds
	}
	check := func(name string, p chat.StatsPeriod, from time.Time, cust, prev, newC, cm, tm, waits, answered int, med float64) {
		t.Helper()
		if !p.From.Equal(from) || p.Customers != cust || p.PreviousCustomers != prev || p.NewCustomers != newC ||
			p.CustomerMessages != cm || p.TeamMessages != tm || p.Waits != waits || p.Answered != answered || median(p) != med {
			t.Errorf("%s: %+v (median %v)", name, p, median(p))
		}
	}
	check("today", s.Today, at(time.March, 18, 0, 0), 2, 1, 1, 3, 1, 2, 1, 600)
	check("week", s.Week, at(time.March, 16, 0, 0), 3, 0, 2, 5, 3, 4, 3, 600)
	check("month", s.Month, at(time.March, 1, 0, 0), 3, 1, 2, 5, 3, 4, 3, 600)

	if s.TotalCustomers != 3 {
		t.Errorf("total customers: %d", s.TotalCustomers)
	}
	if s.Waiting.Conversations != 1 || s.Waiting.OldestSince == nil || !s.Waiting.OldestSince.Equal(at(time.March, 18, 12, 0)) {
		t.Errorf("waiting: %+v", s.Waiting)
	}

	if len(s.Daily) != 30 || s.Daily[0].Date != "2026-02-17" || s.Daily[29].Date != "2026-03-18" {
		t.Fatalf("daily range: %+v", s.Daily)
	}
	want := map[string]chat.StatsDay{
		"2026-03-18": {Date: "2026-03-18", Customers: 2, Messages: 3},
		"2026-03-17": {Date: "2026-03-17", Customers: 1, Messages: 1},
		"2026-03-16": {Date: "2026-03-16", Customers: 1, Messages: 1},
	}
	for _, d := range s.Daily {
		if w, ok := want[d.Date]; (ok && d != w) || (!ok && (d.Customers != 0 || d.Messages != 0)) {
			t.Errorf("daily %s: %+v", d.Date, d)
		}
	}
	for h, n := range s.Hourly {
		w := map[int]int{8: 1, 9: 1, 10: 1, 12: 2}[h]
		if n != w {
			t.Errorf("hour %d: %d, want %d", h, n, w)
		}
	}

	// The old name of the same zone gives the same numbers.
	oldLoc, err := time.LoadLocation("Asia/Katmandu")
	if err != nil {
		t.Fatal(err)
	}
	old, err := e.app.Chat.Stats(ctx, oldLoc, now)
	if err != nil || !slices.Equal(old.Daily, s.Daily) || !slices.Equal(old.Hourly, s.Hourly) {
		t.Errorf("old zone name: %v %+v %v", err, old.Daily, old.Hourly)
	}

	if len(s.Agents) != 2 || s.Agents[0].Name != "Agent" || s.Agents[0].Messages != 3 || s.Agents[0].Conversations != 2 ||
		s.Agents[1].Name != "Zed" || s.Agents[1].Messages != 0 {
		t.Errorf("agents: %+v", s.Agents)
	}
}

func TestPeriodStarts(t *testing.T) {
	loc, _ := time.LoadLocation("Asia/Kathmandu")
	for _, tc := range []struct {
		now             time.Time
		day, week, mnth string
	}{
		{time.Date(2026, 3, 18, 15, 0, 0, 0, loc), "2026-03-18", "2026-03-16", "2026-03-01"},
		{time.Date(2026, 3, 16, 0, 0, 0, 0, loc), "2026-03-16", "2026-03-16", "2026-03-01"},  // Monday midnight
		{time.Date(2026, 3, 1, 23, 59, 0, 0, loc), "2026-03-01", "2026-02-23", "2026-03-01"}, // Sunday
	} {
		d, w, m := chat.PeriodStarts(tc.now)
		if d.Format(time.DateOnly) != tc.day || w.Format(time.DateOnly) != tc.week || m.Format(time.DateOnly) != tc.mnth ||
			d.Hour() != 0 || w.Hour() != 0 || m.Hour() != 0 {
			t.Errorf("%s: %s %s %s", tc.now, d, w, m)
		}
	}
}

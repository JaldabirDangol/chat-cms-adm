package server

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"lqz/api/internal/visitors"
)

// Tests for docs/api/visitors-v1.md.

const (
	androidUA = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36"
	windowsUA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0"
)

func visitorID(n int) string { return fmt.Sprintf("00000000-0000-4000-9000-%012d", n) }

func (e *env) countViews() int {
	e.t.Helper()
	var n int
	if err := e.app.Pool.QueryRow(context.Background(), `SELECT count(*) FROM page_views`).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func TestRecordVisit(t *testing.T) {
	e := newEnv(t)
	anon := e.anon()
	post := func(body any, hdr map[string]string) int {
		t.Helper()
		h := map[string]string{"User-Agent": androidUA}
		for k, v := range hdr {
			h[k] = v
		}
		resp, _ := anon.request("POST", "/api/visits", body, h)
		return resp.StatusCode
	}
	view := func(id, path string) map[string]string {
		return map[string]string{"visitorId": id, "path": path, "timezone": "Asia/Katmandu", "referrer": "https://l.facebook.com/l.php?u=secret"}
	}

	if st := post(view(visitorID(1), "/about?token=secret#x"), nil); st != 204 {
		t.Fatalf("record: %d", st)
	}
	var row string
	if err := e.app.Pool.QueryRow(context.Background(),
		`SELECT concat_ws('|', path, referrer, country, device, browser, os) FROM page_views`).Scan(&row); err != nil {
		t.Fatal(err)
	}
	if row != "/about|facebook.com|NP|mobile|Chrome|Android" {
		t.Errorf("stored: %s", row)
	}

	for name, body := range map[string]map[string]string{
		"visitor id":    view("nope", "/"),
		"relative path": view(visitorID(1), "about"),
		"empty path":    view(visitorID(1), ""),
		"long path":     view(visitorID(1), "/"+strings.Repeat("a", 200)),
		"control char":  view(visitorID(1), "/a\x00"),
	} {
		if st := post(body, nil); st != 422 {
			t.Errorf("%s: %d", name, st)
		}
	}
	if st := post(view(visitorID(1), "/"), map[string]string{"Origin": "https://evil.test"}); st != 403 {
		t.Errorf("foreign origin: %d", st)
	}
	if st := post(view(visitorID(2), "/"), map[string]string{"User-Agent": "Googlebot/2.1"}); st != 204 {
		t.Errorf("bot: %d", st)
	}
	if n := e.countViews(); n != 1 {
		t.Errorf("stored views: %d, want 1", n)
	}

	limited := false
	for range 130 {
		limited = limited || post(view("nope", "/"), nil) == 429
	}
	if !limited {
		t.Error("never rate limited")
	}
}

func TestVisitorStatsAccess(t *testing.T) {
	e := newEnv(t)
	agent, cust := e.login("agent@lqz.test", "Agent"), e.login("cust@example.com", "Cust")
	var s visitors.Stats
	if st := agent.call("GET", "/api/agent/visitors?tz=Asia/Kathmandu", nil, &s); st != 200 || s.Days != 30 || len(s.Daily) != 30 {
		t.Fatalf("default: %d days=%d daily=%d", st, s.Days, len(s.Daily))
	}
	// Chrome still reports Nepal by its old name, which PostgreSQL images don't know.
	if st := agent.call("GET", "/api/agent/visitors?tz=Asia/Katmandu", nil, &s); st != 200 || s.Timezone != "Asia/Katmandu" {
		t.Errorf("old zone name: %d %s", st, s.Timezone)
	}
	_, body := agent.request("GET", "/api/agent/visitors?days=7", nil, nil)
	if strings.Contains(string(body), "null") {
		t.Errorf("empty report has nulls: %s", body)
	}
	for _, q := range []string{"days=8", "days=x", "tz=Nowhere/City"} {
		if st, code := agent.errCode("GET", "/api/agent/visitors?"+q, nil); st != 422 || code != "validation" {
			t.Errorf("%s: %d %s", q, st, code)
		}
	}
	if st, _ := cust.errCode("GET", "/api/agent/visitors", nil); st != 403 {
		t.Errorf("customer: %d", st)
	}
	if st, _ := e.anon().errCode("GET", "/api/agent/visitors", nil); st != 401 {
		t.Errorf("anonymous: %d", st)
	}
}

func TestVisitorStatsNumbers(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	loc, _ := time.LoadLocation("Asia/Kathmandu")
	at := func(day, hour int) time.Time { return time.Date(2026, time.March, day, hour, 0, 0, 0, loc) }
	now := at(18, 15)
	view := func(id int, path, tz, ref, ua string, when time.Time) {
		t.Helper()
		if err := e.app.Visitors.Record(ctx, visitors.View{VisitorID: visitorID(id), Path: path, Timezone: tz, Referrer: ref}, ua); err != nil {
			t.Fatal(err)
		}
		if _, err := e.app.Pool.Exec(ctx, `UPDATE page_views SET created_at = $1 WHERE id = (SELECT max(id) FROM page_views)`, when); err != nil {
			t.Fatal(err)
		}
	}
	const np, us = "Asia/Kathmandu", "America/New_York"
	view(1, "/", np, "", androidUA, at(10, 10))                               // previous 7 days
	view(4, "/", np, "", androidUA, at(11, 16))                               // after the same point: not compared
	view(1, "/", np, "https://www.google.com/", androidUA, at(17, 14))        // yesterday, returning
	view(1, "/rules", np, "", androidUA, at(17, 14).Add(time.Minute))         //
	view(2, "/", us, "https://m.facebook.com/", windowsUA, at(17, 16))        // yesterday, later than now
	view(2, "/", np, "", androidUA, at(18, 0))                                // moved: the latest view counts
	view(3, "/", "", "", windowsUA, now)                                      // unknown country, exactly now
	view(5, "/", np, "", androidUA, now.AddDate(0, -visitors.KeepMonths, -1)) // expired

	s, err := e.app.Visitors.Stats(ctx, loc, 7, now)
	if err != nil {
		t.Fatal(err)
	}
	if !s.From.Equal(at(12, 0)) || s.Visitors != 3 || s.PreviousVisitors != 1 || s.NewVisitors != 2 || s.PageViews != 5 {
		t.Errorf("totals: %+v", s)
	}
	if s.Today != (visitors.Today{Visitors: 2, PreviousVisitors: 1}) {
		t.Errorf("today: %+v", s.Today)
	}
	if len(s.Daily) != 7 || s.Daily[0].Date != "2026-03-12" || s.Daily[5] != (visitors.Day{Date: "2026-03-17", Visitors: 2, PageViews: 3}) ||
		s.Daily[6] != (visitors.Day{Date: "2026-03-18", Visitors: 2, PageViews: 2}) {
		t.Errorf("daily: %+v", s.Daily)
	}
	show := func(in []visitors.Slice) string {
		var parts []string
		for _, x := range in {
			name := "-"
			if x.Name != nil {
				name = *x.Name
			}
			parts = append(parts, fmt.Sprintf("%s=%d", name, x.Visitors))
		}
		return strings.Join(parts, " ")
	}
	for name, c := range map[string][2]string{
		"countries": {show(s.Countries), "NP=2 -=1"},
		"devices":   {show(s.Devices), "mobile=2 desktop=1"},
		"browsers":  {show(s.Browsers), "Chrome=2 Firefox=1"},
		"systems":   {show(s.Systems), "Android=2 Windows=1"},
		"sources":   {show(s.Sources), "-=1 facebook.com=1 google.com=1"},
	} {
		if c[0] != c[1] {
			t.Errorf("%s: %s, want %s", name, c[0], c[1])
		}
	}
	if len(s.Pages) != 2 || s.Pages[0] != (visitors.Page{Path: "/", Visitors: 3, Views: 4}) || s.Pages[1].Path != "/rules" {
		t.Errorf("pages: %+v", s.Pages)
	}

	if n, err := e.app.Visitors.Purge(ctx, now); err != nil || n != 1 || e.countViews() != 7 {
		t.Errorf("purge: %d %v, %d left", n, err, e.countViews())
	}
}

func TestTextingClients(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	a, b, c := e.login("a@example.com", "A"), e.login("b@example.com", "B"), e.login("c@example.com", "C")
	app := map[string]string{"X-Client": "lqz-mobile/1.0.0 (android)"}
	send := func(cl *client, path string, hdr map[string]string) {
		t.Helper()
		if resp, body := cl.request("POST", path, map[string]string{"body": "hi", "clientId": newClientID()}, hdr); resp.StatusCode != 201 {
			t.Fatalf("send: %d %s", resp.StatusCode, body)
		}
	}
	send(a, customerMsgs, nil)
	send(a, customerMsgs, app)
	send(a, customerMsgs, app)
	send(b, customerMsgs, nil)
	send(c, customerMsgs, nil)
	send(agent, agentMsgs(a.conversation().ID), app) // the team is not counted
	if _, err := e.app.Pool.Exec(context.Background(),
		`UPDATE messages SET sent_from = NULL WHERE sender_id = $1`, c.user.ID); err != nil { // an old message
		t.Fatal(err)
	}

	var s visitors.Stats
	agent.call("GET", "/api/agent/visitors?days=7", nil, &s)
	want := visitors.Texting{Web: visitors.Client{Customers: 2, Messages: 2}, App: visitors.Client{Customers: 1, Messages: 2},
		BothCustomers: 1, UnknownMessages: 1}
	if s.Texting != want {
		t.Errorf("texting: %+v, want %+v", s.Texting, want)
	}
}

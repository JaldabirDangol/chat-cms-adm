package server

import (
	"context"
	"encoding/csv"
	"errors"
	"net/http"
	"net/textproto"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"lqz/api/internal/mail"
	"lqz/api/internal/outreach"
)

// Tests for docs/api/outreach-v1.md and docs/api/export-v1.md.

type fakeMailer struct {
	mu   sync.Mutex
	sent []mail.Message
	err  error
}

func (f *fakeMailer) Send(_ context.Context, m mail.Message) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.err != nil {
		return f.err
	}
	f.sent = append(f.sent, m)
	return nil
}

type outreachResults struct{ Results []outreach.Result }

// quietCustomer signs a customer in and dates their only message daysAgo days back.
func quietCustomer(t *testing.T, e *env, name string, daysAgo int) *client {
	t.Helper()
	c := e.login(name+"@example.com", name)
	if st, _ := c.send("/api/chat/conversation/messages", "hi"); st != http.StatusCreated {
		t.Fatalf("%s send: %d", name, st)
	}
	if _, err := e.app.Pool.Exec(t.Context(),
		`UPDATE messages SET created_at = now() - make_interval(days => $2) WHERE sender_id = $1`,
		c.user.ID, daysAgo); err != nil {
		t.Fatal(err)
	}
	return c
}

func statuses(rs []outreach.Result) []string {
	var out []string
	for _, r := range rs {
		s := r.Status
		if r.Reason != nil {
			s += ":" + *r.Reason
		}
		out = append(out, s)
	}
	return out
}

func TestOutreachChat(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	old := quietCustomer(t, e, "olga", 40)
	mid := quietCustomer(t, e, "milo", 10)
	never := e.login("nora@example.com", "nora")
	never.conversation()
	if _, err := e.app.Pool.Exec(t.Context(),
		`INSERT INTO customer_notes (customer_id, nickname) VALUES ($1, 'Olly')`, old.user.ID); err != nil {
		t.Fatal(err)
	}

	var cfg outreach.Config
	if st := agent.call("GET", "/api/agent/outreach/config", nil, &cfg); st != 200 ||
		cfg != (outreach.Config{Email: false, MinQuietDays: 15, CooldownDays: 15, MaxRecipients: 50}) {
		t.Fatalf("config: %d %+v", st, cfg)
	}

	unknown := "00000000-0000-4000-8000-999999999999"
	var res outreachResults
	st := agent.call("POST", "/api/agent/outreach", map[string]any{"channel": "chat",
		"customerIds": []string{old.user.ID, mid.user.ID, never.user.ID, unknown, agent.user.ID},
		"body":        "  Hi {name}, we miss you!  "}, &res)
	want := []string{"sent", "skipped:not_quiet", "skipped:not_quiet", "skipped:not_found", "skipped:not_found"}
	if st != 200 || strings.Join(statuses(res.Results), ",") != strings.Join(want, ",") {
		t.Fatalf("send: %d %v", st, statuses(res.Results))
	}
	// The player sees it as an ordinary reply, with the nickname filled in.
	msgs := old.page("/api/chat/conversation/messages")
	last := msgs.Messages[len(msgs.Messages)-1]
	if last.Body != "Hi Olly, we miss you!" || last.Sender.Role != "agent" {
		t.Errorf("message: %+v", last)
	}

	// Cooldown on chat; the quiet list shows when they were reached.
	agent.call("POST", "/api/agent/outreach", map[string]any{"channel": "chat",
		"customerIds": []string{old.user.ID}, "body": "again"}, &res)
	if got := statuses(res.Results); got[0] != "skipped:reached_recently" {
		t.Errorf("cooldown: %v", got)
	}
	var p quietPage
	agent.call("GET", "/api/agent/customers/quiet?days=15", nil, &p)
	if len(p.Customers) != 1 || p.Customers[0].LastReached.Chat == nil || p.Customers[0].LastReached.Email != nil {
		t.Errorf("quiet list: %+v", p.Customers)
	}
	// After the cooldown it works again. (Customer's own message is still 40 days old.)
	if _, err := e.app.Pool.Exec(t.Context(),
		`UPDATE outreach SET created_at = now() - interval '16 days' WHERE customer_id = $1`, old.user.ID); err != nil {
		t.Fatal(err)
	}
	agent.call("POST", "/api/agent/outreach", map[string]any{"channel": "chat",
		"customerIds": []string{old.user.ID}, "body": "again"}, &res)
	if got := statuses(res.Results); got[0] != "sent" {
		t.Errorf("after cooldown: %v", got)
	}

	// Validation and access.
	ids51 := make([]string, 51)
	for i := range ids51 {
		ids51[i] = newClientID()
	}
	bad := []map[string]any{
		{"channel": "sms", "customerIds": []string{old.user.ID}, "body": "x"},
		{"channel": "chat", "customerIds": []string{old.user.ID}, "body": "x", "subject": "no"},
		{"channel": "chat", "customerIds": []string{}, "body": "x"},
		{"channel": "chat", "customerIds": ids51, "body": "x"},
		{"channel": "chat", "customerIds": []string{old.user.ID, strings.ToUpper(old.user.ID)}, "body": "x"},
		{"channel": "chat", "customerIds": []string{"nope"}, "body": "x"},
		{"channel": "chat", "customerIds": []string{old.user.ID}, "body": "   "},
		{"channel": "chat", "customerIds": []string{old.user.ID}, "body": strings.Repeat("{name}", 600)},
		{"channel": "email", "customerIds": []string{old.user.ID}, "body": "x", "subject": "s"}, // email off
	}
	for i, b := range bad {
		if st, code := agent.errCode("POST", "/api/agent/outreach", b); st != 422 {
			t.Errorf("bad %d: %d %s", i, st, code)
		}
	}
	if st := old.call("POST", "/api/agent/outreach", map[string]any{"channel": "chat",
		"customerIds": []string{old.user.ID}, "body": "x"}, nil); st != http.StatusForbidden {
		t.Errorf("customer: %d", st)
	}
}

func TestOutreachEmail(t *testing.T) {
	e := newEnv(t)
	fm := &fakeMailer{}
	e.app.EnableMail(fm)
	agent := e.login("agent@lqz.test", "Agent")
	old := quietCustomer(t, e, "olga", 40)

	var cfg outreach.Config
	if agent.call("GET", "/api/agent/outreach/config", nil, &cfg); !cfg.Email {
		t.Fatal("email should be on")
	}
	if st, _ := agent.errCode("POST", "/api/agent/outreach", map[string]any{"channel": "email",
		"customerIds": []string{old.user.ID}, "body": "x"}); st != 422 {
		t.Errorf("email without subject: %d", st)
	}
	var res outreachResults
	agent.call("POST", "/api/agent/outreach", map[string]any{"channel": "email",
		"customerIds": []string{old.user.ID}, "subject": "Hi {name}", "body": "Come back, {name}."}, &res)
	if got := statuses(res.Results); len(got) != 1 || got[0] != "queued" {
		t.Fatalf("queued: %v", got)
	}
	if n, err := e.app.Outreach.Deliver(t.Context(), time.Now()); err != nil || n != 1 {
		t.Fatalf("deliver: %d %v", n, err)
	}
	if len(fm.sent) != 1 {
		t.Fatalf("sent %d", len(fm.sent))
	}
	m := fm.sent[0]
	if m.To != "olga@example.com" || m.Subject != "Hi olga" || !strings.HasPrefix(m.Body, "Come back, olga.\n\n—\n") ||
		!strings.Contains(m.Body, m.UnsubscribeURL) || !strings.HasPrefix(m.UnsubscribeURL, testOrigin+"/api/email/unsubscribe?t=") {
		t.Errorf("email: %+v", m)
	}
	var status string
	_ = e.app.Pool.QueryRow(t.Context(), `SELECT status FROM outreach WHERE customer_id = $1`, old.user.ID).Scan(&status)
	if status != "sent" {
		t.Errorf("status %q", status)
	}
	// Email and chat have separate cooldowns.
	agent.call("POST", "/api/agent/outreach", map[string]any{"channel": "chat",
		"customerIds": []string{old.user.ID}, "body": "hi"}, &res)
	if got := statuses(res.Results); got[0] != "sent" {
		t.Errorf("chat after email: %v", got)
	}

	// Unsubscribe: the GET page never unsubscribes; the POST does, without an Origin.
	u, _ := url.Parse(m.UnsubscribeURL)
	path := "/api/email/unsubscribe?" + u.RawQuery
	anon := e.anon()
	resp, body := anon.request("GET", path, nil, nil)
	if resp.StatusCode != 200 || !strings.Contains(string(body), "<form method=\"post\">") ||
		!strings.HasPrefix(resp.Header.Get("Content-Type"), "text/html") {
		t.Fatalf("form: %d %s", resp.StatusCode, body)
	}
	var p quietPage
	agent.call("GET", "/api/agent/customers/quiet?days=15", nil, &p)
	if p.Customers[0].EmailUnsubscribed {
		t.Fatal("GET unsubscribed")
	}
	for range 2 { // idempotent
		resp, body = anon.request("POST", path, "List-Unsubscribe=One-Click",
			map[string]string{"Origin": "", "Content-Type": "application/x-www-form-urlencoded"})
		if resp.StatusCode != 200 || !strings.Contains(string(body), "unsubscribed") {
			t.Fatalf("post: %d %s", resp.StatusCode, body)
		}
	}
	agent.call("GET", "/api/agent/customers/quiet?days=15", nil, &p)
	if !p.Customers[0].EmailUnsubscribed || p.Customers[0].LastReached.Email == nil {
		t.Errorf("after unsubscribe: %+v", p.Customers[0])
	}
	if _, err := e.app.Pool.Exec(t.Context(), `UPDATE outreach SET created_at = now() - interval '16 days'`); err != nil {
		t.Fatal(err)
	}
	agent.call("POST", "/api/agent/outreach", map[string]any{"channel": "email",
		"customerIds": []string{old.user.ID}, "subject": "s", "body": "b"}, &res)
	if got := statuses(res.Results); got[0] != "skipped:unsubscribed" {
		t.Errorf("unsubscribed: %v", got)
	}
	for _, q := range []string{"", "?t=nope", "?t=AAAAAAAAAAAAAAAAAAAAAAAAAA"} {
		if resp, _ := anon.request("GET", "/api/email/unsubscribe"+q, nil, nil); resp.StatusCode != 404 {
			t.Errorf("bad token %q: %d", q, resp.StatusCode)
		}
		if resp, _ := anon.request("POST", "/api/email/unsubscribe"+q, nil, map[string]string{"Origin": ""}); resp.StatusCode != 404 {
			t.Errorf("bad token post %q: %d", q, resp.StatusCode)
		}
	}
}

func TestOutreachEmailFailures(t *testing.T) {
	e := newEnv(t)
	fm := &fakeMailer{err: errors.New("connection reset")}
	e.app.EnableMail(fm)
	agent := e.login("agent@lqz.test", "Agent")
	a := quietCustomer(t, e, "ann", 30)
	b := quietCustomer(t, e, "ben", 30)
	var res outreachResults
	agent.call("POST", "/api/agent/outreach", map[string]any{"channel": "email",
		"customerIds": []string{a.user.ID}, "subject": "s", "body": "b"}, &res)

	// A temporary failure is retried later, not now.
	now := time.Now()
	if n, err := e.app.Outreach.Deliver(t.Context(), now); err != nil || n != 1 {
		t.Fatalf("deliver: %d %v", n, err)
	}
	if n, _ := e.app.Outreach.Deliver(t.Context(), now); n != 0 {
		t.Errorf("retried too soon: %d", n)
	}
	var status string
	var attempts int
	_ = e.app.Pool.QueryRow(t.Context(), `SELECT status, attempts FROM outreach WHERE customer_id = $1`, a.user.ID).Scan(&status, &attempts)
	if status != "queued" || attempts != 1 {
		t.Errorf("after temporary failure: %s %d", status, attempts)
	}
	// A permanent refusal fails at once, and a failed email doesn't block a new one.
	fm.err = &mail.PermanentError{Err: &textproto.Error{Code: 550, Msg: "no such user"}}
	if n, _ := e.app.Outreach.Deliver(t.Context(), now.Add(2*time.Minute)); n != 1 {
		t.Errorf("second try: %d", n)
	}
	_ = e.app.Pool.QueryRow(t.Context(), `SELECT status FROM outreach WHERE customer_id = $1`, a.user.ID).Scan(&status)
	if status != "failed" {
		t.Errorf("after permanent failure: %s", status)
	}
	fm.err = nil
	agent.call("POST", "/api/agent/outreach", map[string]any{"channel": "email",
		"customerIds": []string{a.user.ID, b.user.ID}, "subject": "s", "body": "b"}, &res)
	if got := statuses(res.Results); strings.Join(got, ",") != "queued,queued" {
		t.Errorf("after failure: %v", got)
	}
	if n, _ := e.app.Outreach.Deliver(t.Context(), time.Now()); n != 2 || len(fm.sent) != 2 {
		t.Errorf("deliver both: %d %d", n, len(fm.sent))
	}
}

func TestMessageTemplates(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	type tpl struct{ Template outreach.Template }
	var created tpl
	if st := agent.call("POST", "/api/agent/outreach/templates",
		map[string]any{"title": " Miss you ", "subject": "  ", "body": "Hi {name}"}, &created); st != http.StatusCreated {
		t.Fatalf("create: %d", st)
	}
	if c := created.Template; c.Title != "Miss you" || c.Subject != nil || c.Body != "Hi {name}" {
		t.Errorf("created: %+v", c)
	}
	var updated tpl
	if st := agent.call("POST", "/api/agent/outreach/templates/"+created.Template.ID,
		map[string]any{"title": "Back", "subject": "We miss you", "body": "Come back"}, &updated); st != 200 ||
		updated.Template.Subject == nil || *updated.Template.Subject != "We miss you" {
		t.Errorf("update: %d %+v", st, updated.Template)
	}
	var list struct{ Templates []outreach.Template }
	agent.call("GET", "/api/agent/outreach/templates", nil, &list)
	if len(list.Templates) != 1 || list.Templates[0].Title != "Back" {
		t.Errorf("list: %+v", list.Templates)
	}
	for i, b := range []map[string]any{
		{"title": "", "body": "x"},
		{"title": strings.Repeat("t", 61), "body": "x"},
		{"title": "a\nb", "body": "x"},
		{"title": "t", "body": ""},
		{"title": "t", "subject": strings.Repeat("s", 151), "body": "x"},
	} {
		if st, _ := agent.errCode("POST", "/api/agent/outreach/templates", b); st != 422 {
			t.Errorf("bad %d: %d", i, st)
		}
	}
	if st := agent.call("POST", "/api/agent/outreach/templates/"+created.Template.ID+"/delete", nil, nil); st != http.StatusNoContent {
		t.Errorf("delete: %d", st)
	}
	if st := agent.call("POST", "/api/agent/outreach/templates/"+created.Template.ID+"/delete", nil, nil); st != 404 {
		t.Errorf("delete again: %d", st)
	}
	for range outreach.MaxTemplates {
		agent.call("POST", "/api/agent/outreach/templates", map[string]any{"title": "t", "body": "x"}, nil)
	}
	if st, _ := agent.errCode("POST", "/api/agent/outreach/templates", map[string]any{"title": "t", "body": "x"}); st != 422 {
		t.Errorf("over the cap: %d", st)
	}
	customer := e.login("c@example.com", "c")
	if st := customer.call("GET", "/api/agent/outreach/templates", nil, nil); st != http.StatusForbidden {
		t.Errorf("customer: %d", st)
	}
}

func TestExportCustomers(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	evil := quietCustomer(t, e, "evil", 20)
	if _, err := e.app.Pool.Exec(t.Context(), `UPDATE users SET name = '=HYPERLINK("x")' WHERE id = $1`, evil.user.ID); err != nil {
		t.Fatal(err)
	}
	web := e.login("web@example.com", "Web Person")
	web.send("/api/chat/conversation/messages", "one")
	web.request("POST", "/api/chat/conversation/messages", map[string]string{"body": "two", "clientId": newClientID()},
		map[string]string{"X-Client": "lqz-mobile/1.0.0"})

	resp, body := agent.request("GET", "/api/agent/export/customers.csv?tz=Asia/Kathmandu", nil, nil)
	if resp.StatusCode != 200 || resp.Header.Get("Content-Type") != "text/csv; charset=utf-8" ||
		!strings.HasPrefix(resp.Header.Get("Content-Disposition"), `attachment; filename="customers-`) {
		t.Fatalf("export: %d %v", resp.StatusCode, resp.Header)
	}
	text := strings.TrimPrefix(string(body), "\uFEFF")
	if len(text) == len(body) {
		t.Error("no byte-order mark")
	}
	rows, err := csv.NewReader(strings.NewReader(text)).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(rows[0], ",") != "name,nickname,email,joined,first_message,last_message,messages,from_website,from_app,scam_alert,scam_reason,team_note,customer_note,last_reached_chat,last_reached_email,email_unsubscribed" {
		t.Errorf("header: %v", rows[0])
	}
	if len(rows) != 3 { // agents aren't customers
		t.Fatalf("rows: %v", rows)
	}
	w, ev := rows[1], rows[2] // newest first
	if w[2] != "web@example.com" || w[6] != "2" || w[7] != "1" || w[8] != "1" || w[4] == "" {
		t.Errorf("web row: %v", w)
	}
	if ev[0] != `'=HYPERLINK("x")` {
		t.Errorf("formula not neutralised: %q", ev[0])
	}

	if st, _ := agent.errCode("GET", "/api/agent/export/customers.csv?tz=Nowhere/Land", nil); st != 422 {
		t.Errorf("bad tz: %d", st)
	}
	if st := web.call("GET", "/api/agent/export/customers.csv", nil, nil); st != http.StatusForbidden {
		t.Errorf("customer: %d", st)
	}
}

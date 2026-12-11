package server

import (
	"context"
	"errors"
	"slices"
	"sync"
	"testing"
	"time"

	"lqz/api/internal/push"
)

// Push notifications (docs/api/push-v1.md).

type fakeSender struct {
	mu   sync.Mutex
	sent []push.Notification
	errs map[string]error // by token
	hook func()           // runs during a send
}

func (f *fakeSender) Send(_ context.Context, n push.Notification) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.sent = append(f.sent, n)
	if f.hook != nil {
		f.hook()
	}
	return f.errs[n.Token]
}

// take returns and forgets what was sent, ordered by token.
func (f *fakeSender) take() []push.Notification {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := f.sent
	f.sent = nil
	slices.SortFunc(out, func(a, b push.Notification) int {
		if a.Token < b.Token {
			return -1
		}
		return 1
	})
	return out
}

func pushEnv(t *testing.T) (*env, *fakeSender) {
	e := newEnv(t)
	f := &fakeSender{errs: map[string]error{}}
	e.app.EnablePush(f)
	return e, f
}

// phone creates an app session for c's user and registers its push token.
func (c *client) phone(token string, sound bool) string {
	c.e.t.Helper()
	bt, err := c.e.app.Sessions.CreateMobile(context.Background(), c.user.ID, token)
	if err != nil {
		c.e.t.Fatal(err)
	}
	resp, data := c.e.anon().request("POST", "/api/me/push-device", map[string]any{"token": token, "sound": sound}, bearer(bt))
	if resp.StatusCode != 200 || string(data) != "{\"enabled\":true}\n" {
		c.e.t.Fatalf("register %s: %d %q", token, resp.StatusCode, data)
	}
	return bt
}

// deliver runs the worker as if d had passed.
func (e *env) deliver(d time.Duration) int {
	e.t.Helper()
	n, err := e.app.Push.Deliver(context.Background(), time.Now().Add(d))
	if err != nil {
		e.t.Fatal(err)
	}
	return n
}

func TestPushRegistration(t *testing.T) {
	e := newEnv(t)
	ana := e.login("ana@example.com", "Ana")
	bt, _ := e.app.Sessions.CreateMobile(context.Background(), ana.user.ID, "Pixel")
	body := map[string]any{"token": "tok", "sound": true}

	// Push not configured: says so, stores nothing, queues nothing.
	resp, data := e.anon().request("POST", "/api/me/push-device", body, bearer(bt))
	if resp.StatusCode != 200 || string(data) != "{\"enabled\":false}\n" || count(t, e, `SELECT count(*) FROM push_devices`) != 0 {
		t.Fatalf("push off: %d %q", resp.StatusCode, data)
	}

	e.app.EnablePush(&fakeSender{})
	if st, _ := e.anon().errCode("POST", "/api/me/push-device", body); st != 401 {
		t.Errorf("signed out: %d", st)
	}
	for _, path := range []string{"/api/me/push-device", "/api/me/push-device/delete"} {
		if st, _ := ana.errCode("POST", path, body); st != 403 {
			t.Errorf("web session %s: %d", path, st)
		}
	}
	for _, bad := range []string{"", "with space", "line\nbreak", "é", string(make([]byte, 5000))} {
		if resp, _ := e.anon().request("POST", "/api/me/push-device", map[string]any{"token": bad}, bearer(bt)); resp.StatusCode != 422 {
			t.Errorf("token %.10q: %d", bad, resp.StatusCode)
		}
	}
	// A new token replaces the session's old one; another account on the same phone takes it over.
	for _, tok := range []string{"tok", "tok2"} {
		e.anon().request("POST", "/api/me/push-device", map[string]any{"token": tok, "sound": true}, bearer(bt))
	}
	bob := e.login("bob@example.com", "Bob")
	bobToken := bob.phone("tok2", false)
	if n := count(t, e, `SELECT count(*) FROM push_devices`); n != 1 {
		t.Fatalf("devices: %d", n)
	}
	for range 2 { // idempotent
		if resp, _ := e.anon().request("POST", "/api/me/push-device/delete", nil, bearer(bobToken)); resp.StatusCode != 204 {
			t.Errorf("delete: %d", resp.StatusCode)
		}
	}
	if n := count(t, e, `SELECT count(*) FROM push_devices`); n != 0 {
		t.Fatalf("after delete: %d", n)
	}
}

func TestPushDelivery(t *testing.T) {
	e, f := pushEnv(t)
	ana, bob, agent := e.login("ana@example.com", "Ana"), e.login("bob@example.com", "Bob"), e.login("agent@lqz.test", "Agent")
	ana.phone("ana", true)
	bob.phone("bob", true)
	agent.phone("team1", true)
	team2 := agent.phone("team2", false)

	// A burst from a customer: one push per team phone listing both messages (Messenger style),
	// not to any customer.
	ana.send(customerMsgs, "first")
	ana.send(customerMsgs, "second")
	if n := e.deliver(0); n != 0 {
		t.Fatalf("sent before the delay: %d", n)
	}
	e.deliver(push.Delay)
	conv := ana.conversation().ID
	got := f.take()
	want := []push.Notification{
		{Token: "team1", Title: "Ana · 2 new messages", Body: "first\nsecond", ConversationID: conv, Sound: true, Badge: 1},
		{Token: "team2", Title: "Ana · 2 new messages", Body: "first\nsecond", ConversationID: conv, Sound: false, Badge: 1},
	}
	if !slices.Equal(got, want) {
		t.Fatalf("customer burst: %+v", got)
	}
	if n := e.deliver(time.Hour); n != 0 || len(f.take()) != 0 {
		t.Fatal("delivered twice")
	}

	// The reply goes to that customer only, under the support name, never the agent's.
	agentMsgs := "/api/agent/conversations/" + conv + "/messages"
	agent.send(agentMsgs, "hello")
	e.deliver(push.Delay)
	if got := f.take(); len(got) != 1 || got[0].Token != "ana" || got[0].Title != "Lucy Queen Zone" || got[0].Body != "hello" ||
		got[0].Badge != 1 {
		t.Fatalf("reply: %+v", got)
	}

	// The app icon count: team phones count conversations with unread messages, customers count
	// unread messages. (Replying marked Ana's conversation read for the team.)
	ana.send(customerMsgs, "again")
	bob.send(customerMsgs, "yo")
	e.deliver(push.Delay)
	got = f.take()
	if len(got) != 4 {
		t.Fatalf("team badge: %+v", got)
	}
	for _, n := range got {
		if n.Badge != 2 {
			t.Fatalf("team badge: %+v", got)
		}
	}
	agent.send(agentMsgs, "still here")
	agent.send(agentMsgs, "ping")
	e.deliver(push.Delay)
	if got := f.take(); len(got) != 1 || got[0].Token != "ana" || got[0].Badge != 2 {
		t.Fatalf("customer badge: %+v", got)
	}

	// Read within the delay: no push.
	_, m := agent.send(agentMsgs, "are you there?")
	if st := ana.call("POST", "/api/chat/conversation/read", map[string]string{"messageId": m.ID}, nil); st >= 300 {
		t.Fatalf("read: %d", st)
	}
	e.deliver(push.Delay)
	if got := f.take(); len(got) != 0 {
		t.Fatalf("read message pushed: %+v", got)
	}

	// Signing one team phone out stops only that one, also for a push already queued.
	ana.send(customerMsgs, "third")
	if resp, _ := e.anon().request("POST", "/api/auth/logout", nil, bearer(team2)); resp.StatusCode >= 300 {
		t.Fatalf("logout: %d", resp.StatusCode)
	}
	e.deliver(push.Delay)
	if got := f.take(); len(got) != 1 || got[0].Token != "team1" {
		t.Fatalf("after sign-out: %+v", got)
	}

	// Account deletion takes the phone and its queued pushes along.
	agent.send(agentMsgs, "bye")
	if st := ana.call("POST", "/api/me/delete", map[string]bool{"confirm": true}, nil); st != 204 {
		t.Fatalf("delete account: %d", st)
	}
	e.deliver(push.Delay)
	if got := f.take(); len(got) != 0 {
		t.Fatalf("deleted account: %+v", got)
	}
}

func TestPushFailures(t *testing.T) {
	e, f := pushEnv(t)
	ana, agent := e.login("ana@example.com", "Ana"), e.login("agent@lqz.test", "Agent")
	agent.phone("gone", true)
	agent.phone("flaky", true)
	agent.phone("ok", true)
	f.errs["gone"] = push.ErrUnregistered
	f.errs["flaky"] = &push.TemporaryError{Err: errors.New("503")}

	// The dead token is removed; the temporary failure is retried for that phone alone.
	ana.send(customerMsgs, "hi")
	e.deliver(push.Delay)
	if len(f.take()) != 3 || count(t, e, `SELECT count(*) FROM push_devices WHERE token = 'gone'`) != 0 {
		t.Fatal("unregistered device kept")
	}
	e.deliver(push.Delay + time.Minute)
	if got := f.take(); len(got) != 1 || got[0].Token != "flaky" {
		t.Fatalf("retry: %+v", got)
	}
	// Given up after 5 attempts in all.
	for i := 1; i <= 10; i++ {
		e.deliver(time.Duration(i) * time.Hour)
	}
	if got := f.take(); len(got) != 3 || count(t, e, `SELECT count(*) FROM push_pending`) != 0 {
		t.Fatalf("attempts after the retry: %d", len(got))
	}

	// A message that arrives during a send keeps its own push.
	delete(f.errs, "flaky")
	if _, err := e.app.Pool.Exec(context.Background(), `DELETE FROM push_devices WHERE token <> 'ok'`); err != nil {
		t.Fatal(err)
	}
	ana.send(customerMsgs, "one")
	f.hook = func() {
		f.hook = nil
		ana.send(customerMsgs, "two")
	}
	e.deliver(push.Delay)
	e.deliver(2 * push.Delay)
	if got := f.take(); len(got) != 2 || got[0].Body == got[1].Body {
		t.Fatalf("message during a send: %+v", got)
	}
}

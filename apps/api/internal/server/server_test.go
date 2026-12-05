package server

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"

	"lqz/api/internal/auth"
	"lqz/api/internal/chat"
	"lqz/api/internal/config"
	"lqz/api/internal/users"
)

const (
	customerMsgs = "/api/chat/conversation/messages"
)

func agentMsgs(convID string) string { return "/api/agent/conversations/" + convID + "/messages" }

func count(t *testing.T, e *env, sql string, args ...any) int {
	t.Helper()
	var n int
	if err := e.app.Pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestHealthAndHeaders(t *testing.T) {
	e := newEnv(t)
	c := e.anon()
	for _, p := range []string{"/healthz", "/readyz"} {
		resp, _ := c.request("GET", p, nil, nil)
		if resp.StatusCode != 200 {
			t.Errorf("%s: %d", p, resp.StatusCode)
		}
	}
	resp, body := c.request("GET", "/api/nope", nil, nil)
	if resp.StatusCode != 404 || !strings.Contains(string(body), `"not_found"`) {
		t.Errorf("unknown route: %d %s", resp.StatusCode, body)
	}
	if resp.Header.Get("X-Content-Type-Options") != "nosniff" || resp.Header.Get("X-Request-ID") == "" ||
		resp.Header.Get("X-Frame-Options") != "DENY" {
		t.Errorf("missing security headers: %v", resp.Header)
	}
}

func TestAuthConfig(t *testing.T) {
	e := newEnv(t)
	var out flags
	e.anon().call("GET", "/api/auth/config", nil, &out)
	if out["google"] || !out["devLogin"] || out["passwordLogin"] {
		t.Fatalf("config: %v", out)
	}
	var withPw flags
	newEnv(t, withPasswordLogin).anon().call("GET", "/api/auth/config", nil, &withPw)
	if !withPw["passwordLogin"] {
		t.Fatalf("config with password login: %v", withPw)
	}
}

const (
	pwEmail    = "desk@lqz.test"
	pwPassword = "correct horse"
)

func withPasswordLogin(c *config.Config) {
	c.AgentLoginEmail, c.AgentLoginPassword = pwEmail, pwPassword
	c.AgentEmails = append(c.AgentEmails, pwEmail) // config.parse does this
}

func TestPasswordLogin(t *testing.T) {
	e := newEnv(t, withPasswordLogin)
	const path = "/api/auth/password"

	c := e.anon()
	var out struct{ User users.User }
	if st := c.call("POST", path, map[string]string{"email": " Desk@LQZ.test ", "password": pwPassword}, &out); st != 200 {
		t.Fatalf("login: %d", st)
	}
	if out.User.Email != pwEmail || out.User.Role != users.RoleAgent || out.User.Name != "desk" {
		t.Fatalf("user: %+v", out.User)
	}
	// The session works on agent endpoints.
	var me struct{ User users.User }
	if st := c.call("GET", "/api/me", nil, &me); st != 200 || me.User.ID != out.User.ID {
		t.Fatalf("/me: %d %+v", st, me)
	}
	if st, _ := c.errCode("GET", "/api/agent/conversations", nil); st != 200 {
		t.Fatalf("agent endpoint: %d", st)
	}
	// Same user on the next login.
	again := e.anon()
	var out2 struct{ User users.User }
	again.call("POST", path, map[string]string{"email": pwEmail, "password": pwPassword}, &out2)
	if out2.User.ID != out.User.ID {
		t.Fatal("second login created another user")
	}

	// Wrong password, wrong email, password case: same 401 and no cookie.
	for _, body := range []map[string]string{
		{"email": pwEmail, "password": "wrong"},
		{"email": "other@lqz.test", "password": pwPassword},
		{"email": pwEmail, "password": "Correct horse"},
		{"email": pwEmail, "password": pwPassword + " "},
	} {
		resp, raw := e.anon().request("POST", path, body, nil)
		if resp.StatusCode != 401 || !strings.Contains(string(raw), "Email or password is incorrect.") || len(resp.Cookies()) != 0 {
			t.Errorf("%v: %d %s cookies=%v", body, resp.StatusCode, raw, resp.Cookies())
		}
	}
	for _, body := range []any{
		map[string]string{"email": "", "password": "x"},
		map[string]string{"email": pwEmail, "password": ""},
	} {
		if st, code := e.anon().errCode("POST", path, body); st != 422 || code != "validation" {
			t.Errorf("%v: %d %s", body, st, code)
		}
	}
	if st, code := e.anon().errCode("POST", path, map[string]string{"email": pwEmail, "password": pwPassword, "name": "x"}); st != 400 || code != "bad_request" {
		t.Errorf("unknown field: %d %s", st, code)
	}

	disabled := newEnv(t)
	if st, code := disabled.anon().errCode("POST", path, map[string]string{"email": pwEmail, "password": pwPassword}); st != 404 || code != "not_found" {
		t.Fatalf("not configured: %d %s", st, code)
	}
}

func TestPasswordLoginRateLimit(t *testing.T) {
	e := newEnv(t, withPasswordLogin)
	for i := 0; i < 10; i++ {
		e.anon().request("POST", "/api/auth/password", map[string]string{"email": pwEmail, "password": "guess"}, nil)
	}
	// Even the right password is refused once the limit is hit.
	if st, code := e.anon().errCode("POST", "/api/auth/password", map[string]string{"email": pwEmail, "password": pwPassword}); st != 429 || code != "rate_limited" {
		t.Fatalf("11th attempt: %d %s", st, code)
	}
}

func TestDevLogin(t *testing.T) {
	e := newEnv(t)
	c := e.login("Player@Example.com", "  Lucy   Player ")
	if c.user.Email != "player@example.com" || c.user.Name != "Lucy Player" || c.user.Role != users.RoleCustomer || c.user.ID == "" {
		t.Fatalf("user: %+v", c.user)
	}
	if n := count(t, e, `SELECT count(*) FROM sessions WHERE user_id = $1 AND revoked_at IS NULL`, c.user.ID); n != 1 {
		t.Fatalf("sessions = %d", n)
	}
	// Cookie flags.
	resp, _ := e.anon().request("POST", "/api/auth/dev-login", map[string]string{"email": "x@example.com", "name": "X"}, nil)
	ck := resp.Cookies()
	if len(ck) != 1 || ck[0].Name != auth.CookieName || !ck[0].HttpOnly || ck[0].SameSite != http.SameSiteLaxMode || ck[0].Secure {
		t.Fatalf("cookie: %+v", ck)
	}
	// Same email again: same user; agent allowlist re-evaluated on each login.
	if again := e.login("player@example.com", "Lucy"); again.user.ID != c.user.ID {
		t.Fatal("second login created another user")
	}
	if a := e.login("AGENT@lqz.test", ""); a.user.Role != users.RoleAgent || a.user.Name != "agent" {
		t.Fatalf("agent: %+v", a.user)
	}
	e.app.Users = users.NewService(e.app.Pool, nil) // agent removed from allowlist
	if a := e.login("agent@lqz.test", "A"); a.user.Role != users.RoleCustomer {
		t.Fatal("role not re-evaluated at login")
	}

	for _, body := range []any{
		map[string]string{"email": "not-an-email", "name": "x"},
		map[string]string{"email": "", "name": "x"},
		map[string]string{"email": "a@b.com", "name": strings.Repeat("n", 101)},
	} {
		if st, code := e.anon().errCode("POST", "/api/auth/dev-login", body); st != 422 || code != "validation" {
			t.Errorf("%v: %d %s", body, st, code)
		}
	}
	if st, code := e.anon().errCode("POST", "/api/auth/dev-login", map[string]string{"email": "a@b.com", "extra": "1"}); st != 400 || code != "bad_request" {
		t.Errorf("unknown field: %d %s", st, code)
	}

	disabled := newEnv(t, func(c *config.Config) { c.DevLogin = false })
	if st, code := disabled.anon().errCode("POST", "/api/auth/dev-login", map[string]string{"email": "a@b.com", "name": "a"}); st != 404 || code != "not_found" {
		t.Fatalf("disabled dev login: %d %s", st, code)
	}
}

func TestDevLoginRateLimit(t *testing.T) {
	e := newEnv(t)
	for i := 0; i < 10; i++ {
		e.login("p@example.com", "p")
	}
	if st, code := e.anon().errCode("POST", "/api/auth/dev-login", map[string]string{"email": "p@example.com", "name": "p"}); st != 429 || code != "rate_limited" {
		t.Fatalf("11th login: %d %s", st, code)
	}
}

func TestMe(t *testing.T) {
	e := newEnv(t)
	if st, code := e.anon().errCode("GET", "/api/me", nil); st != 401 || code != "unauthorized" {
		t.Fatalf("anon /me: %d %s", st, code)
	}
	c := e.login("me@example.com", "Me")
	var out struct{ User users.User }
	if st := c.call("GET", "/api/me", nil, &out); st != 200 || out.User.ID != c.user.ID {
		t.Fatalf("/me: %d %+v", st, out)
	}
	// A forged cookie is rejected.
	u, _ := url.Parse(e.srv.URL)
	c.jar.SetCookies(u, []*http.Cookie{{Name: auth.CookieName, Value: "forged"}})
	if st, _ := c.errCode("GET", "/api/me", nil); st != 401 {
		t.Fatalf("forged cookie: %d", st)
	}
}

func TestLogout(t *testing.T) {
	e := newEnv(t)
	c := e.login("bye@example.com", "Bye")
	conn := c.mustDial()

	resp, _ := c.request("POST", "/api/auth/logout", nil, nil)
	if resp.StatusCode != 204 {
		t.Fatalf("logout: %d", resp.StatusCode)
	}
	if st, _ := c.errCode("GET", "/api/me", nil); st != 401 {
		t.Fatalf("/me after logout: %d", st)
	}
	if n := count(t, e, `SELECT count(*) FROM sessions WHERE user_id = $1 AND revoked_at IS NOT NULL`, c.user.ID); n != 1 {
		t.Fatalf("revoked sessions = %d", n)
	}
	// The socket opened with that session is closed by the server.
	_, err := readEvent(t, conn, 5*time.Second)
	if st := websocket.CloseStatus(err); st != websocket.StatusPolicyViolation {
		t.Fatalf("socket after logout: status %d err %v", st, err)
	}
	// Logging out again (no session) is still 204.
	if resp, _ := c.request("POST", "/api/auth/logout", nil, nil); resp.StatusCode != 204 {
		t.Fatalf("second logout: %d", resp.StatusCode)
	}
}

func TestCSRF(t *testing.T) {
	e := newEnv(t)
	c := e.login("csrf@example.com", "C")
	body := map[string]string{"body": "hi", "clientId": newClientID()}
	for name, hdr := range map[string]map[string]string{
		"no origin":     {"Origin": ""},
		"evil origin":   {"Origin": "https://evil.com"},
		"other port":    {"Origin": "http://localhost:3001"},
		"cross-site":    {"Origin": "", "Sec-Fetch-Site": "cross-site"},
		"evil + header": {"Origin": "https://evil.com", "Sec-Fetch-Site": "same-origin"},
	} {
		resp, data := c.request("POST", customerMsgs, body, hdr)
		if resp.StatusCode != 403 || !strings.Contains(string(data), `"forbidden"`) {
			t.Errorf("%s: %d %s", name, resp.StatusCode, data)
		}
	}
	if resp, _ := c.request("POST", "/api/auth/logout", nil, map[string]string{"Origin": "https://evil.com"}); resp.StatusCode != 403 {
		t.Errorf("cross-origin logout: %d", resp.StatusCode)
	}
	resp, _ := c.request("POST", customerMsgs, body, map[string]string{"Origin": "", "Sec-Fetch-Site": "same-origin"})
	if resp.StatusCode != 201 {
		t.Errorf("Sec-Fetch-Site same-origin: %d", resp.StatusCode)
	}
	if n := count(t, e, `SELECT count(*) FROM messages`); n != 1 {
		t.Errorf("messages = %d, rejected requests must not write", n)
	}
}

func TestConversationAutoCreateAndRoles(t *testing.T) {
	e := newEnv(t)
	if st, _ := e.anon().errCode("GET", "/api/chat/conversation", nil); st != 401 {
		t.Fatalf("anon: %d", st)
	}
	if st, _ := e.anon().errCode("GET", "/api/agent/conversations", nil); st != 401 {
		t.Fatalf("anon agent: %d", st)
	}
	cust := e.login("cust@example.com", "Cust")
	conv := cust.conversation()
	if conv.ID == "" || conv.Customer.ID != cust.user.ID || conv.Customer.Email != "cust@example.com" ||
		conv.Status != "open" || conv.LastMessageAt != nil {
		t.Fatalf("conversation: %+v", conv)
	}
	if again := cust.conversation(); again.ID != conv.ID {
		t.Fatal("second call created another conversation")
	}

	agent := e.login("agent@lqz.test", "Agent")
	for _, p := range []struct{ method, path string }{
		{"GET", "/api/chat/conversation"}, {"GET", customerMsgs}, {"POST", customerMsgs},
	} {
		if st, code := agent.errCode(p.method, p.path, map[string]string{"body": "x", "clientId": newClientID()}); st != 403 || code != "forbidden" {
			t.Errorf("agent %s %s: %d %s", p.method, p.path, st, code)
		}
	}
	for _, p := range []struct{ method, path string }{
		{"GET", "/api/agent/conversations"}, {"GET", agentMsgs(conv.ID)}, {"POST", agentMsgs(conv.ID)},
	} {
		if st, code := cust.errCode(p.method, p.path, map[string]string{"body": "x", "clientId": newClientID()}); st != 403 || code != "forbidden" {
			t.Errorf("customer %s %s: %d %s", p.method, p.path, st, code)
		}
	}
	if n := count(t, e, `SELECT count(*) FROM conversations`); n != 1 {
		t.Fatalf("conversations = %d (agents must not get one)", n)
	}
}

func TestAgentFlow(t *testing.T) {
	e := newEnv(t)
	alice := e.login("alice@example.com", "Alice")
	bob := e.login("bob@example.com", "Bob")
	agent := e.login("agent@lqz.test", "Agent")
	alice.send(customerMsgs, "hello from alice")
	time.Sleep(5 * time.Millisecond)
	bob.send(customerMsgs, "hello from bob")
	bobConv := bob.conversation()

	var list struct{ Conversations []chat.Conversation }
	if st := agent.call("GET", "/api/agent/conversations?limit=10", nil, &list); st != 200 || len(list.Conversations) != 2 {
		t.Fatalf("list: %d %+v", st, list)
	}
	if list.Conversations[0].ID != bobConv.ID || list.Conversations[0].LastMessageAt == nil {
		t.Fatal("not ordered by newest activity")
	}
	for _, bad := range []string{"?limit=0", "?limit=101", "?limit=x"} {
		if st, _ := agent.errCode("GET", "/api/agent/conversations"+bad, nil); st != 422 {
			t.Errorf("limit %s: %d", bad, st)
		}
	}

	st, reply := agent.send(agentMsgs(bobConv.ID), "how can we help?")
	if st != 201 || reply.Sender.Role != users.RoleAgent || reply.ConversationID != bobConv.ID {
		t.Fatalf("agent send: %d %+v", st, reply)
	}
	p := bob.page(customerMsgs)
	if len(p.Messages) != 2 || p.Messages[1].ID != reply.ID || p.Messages[0].Sender.Role != users.RoleCustomer {
		t.Fatalf("bob sees: %+v", p)
	}
	if ap := agent.page(agentMsgs(bobConv.ID)); len(ap.Messages) != 2 {
		t.Fatalf("agent page: %+v", ap)
	}
	if len(alice.page(customerMsgs).Messages) != 1 {
		t.Fatal("alice sees other conversations")
	}
	for _, id := range []string{"00000000-0000-4000-8000-000000000000", "not-a-uuid"} {
		if st, code := agent.errCode("GET", agentMsgs(id), nil); st != 404 || code != "not_found" {
			t.Errorf("unknown conversation %s: %d %s", id, st, code)
		}
		if st, _ := agent.errCode("POST", agentMsgs(id), map[string]string{"body": "x", "clientId": newClientID()}); st != 404 {
			t.Errorf("send to unknown conversation %s: %d", id, st)
		}
	}
}

func TestSendValidation(t *testing.T) {
	e := newEnv(t)
	c := e.login("v@example.com", "V")
	cases := map[string]any{
		"empty":            map[string]string{"body": "", "clientId": newClientID()},
		"whitespace":       map[string]string{"body": " \n\t ", "clientId": newClientID()},
		"too long":         map[string]string{"body": strings.Repeat("é", 4001), "clientId": newClientID()},
		"bad clientId":     map[string]string{"body": "hi", "clientId": "123"},
		"missing clientId": map[string]string{"body": "hi"},
	}
	for name, body := range cases {
		if st, code := c.errCode("POST", customerMsgs, body); st != 422 || code != "validation" {
			t.Errorf("%s: %d %s", name, st, code)
		}
	}
	if st, code := c.errCode("POST", customerMsgs, map[string]any{"body": "hi", "clientId": newClientID(), "x": 1}); st != 400 || code != "bad_request" {
		t.Errorf("unknown field: %d %s", st, code)
	}
	if st, _ := c.errCode("POST", customerMsgs, `{"body":`); st != 400 {
		t.Errorf("malformed: %d", st)
	}
	resp, _ := c.request("POST", customerMsgs, `{"body":"hi","clientId":"`+newClientID()+`"}`, map[string]string{"Content-Type": "text/plain"})
	if resp.StatusCode != 400 {
		t.Errorf("text/plain: %d", resp.StatusCode)
	}
	if st, m := c.send(customerMsgs, "  "+strings.Repeat("é", 4000)+"\n"); st != 201 || len([]rune(m.Body)) != 4000 {
		t.Errorf("4000 chars (trimmed): %d", st)
	}
	if n := count(t, e, `SELECT count(*) FROM messages`); n != 1 {
		t.Errorf("messages = %d", n)
	}
}

func TestIdempotentSend(t *testing.T) {
	e := newEnv(t)
	c := e.login("idem@example.com", "I")
	body := map[string]string{"body": "only once", "clientId": newClientID()}
	var first, second struct{ Message chat.Message }
	if st := c.call("POST", customerMsgs, body, &first); st != 201 {
		t.Fatalf("first: %d", st)
	}
	if st := c.call("POST", customerMsgs, body, &second); st != 200 {
		t.Fatalf("retry: %d", st)
	}
	if first.Message.ID != second.Message.ID || second.Message.ClientID == nil || *second.Message.ClientID != body["clientId"] {
		t.Fatalf("retry returned a different message: %+v vs %+v", first.Message, second.Message)
	}
	// The same clientId from another sender is a different message.
	other := e.login("other@example.com", "O")
	if st := other.call("POST", customerMsgs, body, nil); st != 201 {
		t.Fatalf("other sender: %d", st)
	}
	// Reusing a clientId in another conversation is rejected.
	agent := e.login("agent@lqz.test", "A")
	ab := map[string]string{"body": "reply", "clientId": newClientID()}
	agent.call("POST", agentMsgs(c.conversation().ID), ab, nil)
	if st, _ := agent.errCode("POST", agentMsgs(other.conversation().ID), ab); st != 422 {
		t.Fatalf("clientId reused across conversations: %d", st)
	}
	if n := count(t, e, `SELECT count(*) FROM messages`); n != 3 {
		t.Fatalf("messages = %d", n)
	}
}

func TestConcurrentDuplicateSends(t *testing.T) {
	e := newEnv(t)
	c := e.login("race@example.com", "R")
	c.conversation()
	conn := c.mustDial()
	body := map[string]string{"body": "racing", "clientId": newClientID()}
	const n = 12
	var (
		wg       sync.WaitGroup
		mu       sync.Mutex
		ids      = map[string]int{}
		statuses = map[int]int{}
	)
	for i := 0; i < n; i++ {
		wg.Go(func() {
			var out struct{ Message chat.Message }
			resp, data := c.request("POST", customerMsgs, body, nil)
			_ = json.Unmarshal(data, &out)
			mu.Lock()
			ids[out.Message.ID]++
			statuses[resp.StatusCode]++
			mu.Unlock()
		})
	}
	wg.Wait()
	if len(ids) != 1 || statuses[201] != 1 || statuses[200] != n-1 {
		t.Fatalf("ids=%v statuses=%v", ids, statuses)
	}
	if got := count(t, e, `SELECT count(*) FROM messages WHERE client_id = $1`, body["clientId"]); got != 1 {
		t.Fatalf("rows = %d", got)
	}
	// Exactly one message event (and one conversation update) is broadcast.
	if ev, err := readEvent(t, conn, 2*time.Second); err != nil || ev.Type != "message.created" {
		t.Fatalf("event: %+v %v", ev, err)
	}
	if ev, err := readEvent(t, conn, 2*time.Second); err != nil || ev.Type != "conversation.updated" {
		t.Fatalf("update event: %+v %v", ev, err)
	}
	if ev, err := readEvent(t, conn, 300*time.Millisecond); err == nil {
		t.Fatalf("duplicate event: %+v", ev)
	}
}

func TestPagination(t *testing.T) {
	e := newEnv(t)
	c := e.login("page@example.com", "P")
	var sent []chat.Message
	for i := 0; i < 7; i++ {
		st, m := c.send(customerMsgs, "message "+string(rune('a'+i)))
		if st != 201 {
			t.Fatalf("send %d: %d", i, st)
		}
		sent = append(sent, m)
	}
	ids := func(ms []chat.Message) string {
		var s []string
		for _, m := range ms {
			s = append(s, m.Body[len(m.Body)-1:])
		}
		return strings.Join(s, "")
	}

	p := c.page(customerMsgs)
	if ids(p.Messages) != "abcdefg" || p.HasMore {
		t.Fatalf("default page: %s %v", ids(p.Messages), p.HasMore)
	}
	p = c.page(customerMsgs + "?limit=3")
	if ids(p.Messages) != "efg" || !p.HasMore {
		t.Fatalf("latest 3: %s %v", ids(p.Messages), p.HasMore)
	}
	p = c.page(customerMsgs + "?limit=3&before=" + p.Messages[0].ID)
	if ids(p.Messages) != "bcd" || !p.HasMore {
		t.Fatalf("before: %s %v", ids(p.Messages), p.HasMore)
	}
	p = c.page(customerMsgs + "?limit=3&before=" + p.Messages[0].ID)
	if ids(p.Messages) != "a" || p.HasMore {
		t.Fatalf("oldest: %s %v", ids(p.Messages), p.HasMore)
	}

	// Gap-free catch-up with after=.
	p = c.page(customerMsgs + "?limit=3&after=" + sent[0].ID)
	if ids(p.Messages) != "bcd" || !p.HasMore {
		t.Fatalf("after: %s %v", ids(p.Messages), p.HasMore)
	}
	p = c.page(customerMsgs + "?limit=3&after=" + p.Messages[2].ID)
	if ids(p.Messages) != "efg" || p.HasMore {
		t.Fatalf("after 2: %s %v", ids(p.Messages), p.HasMore)
	}
	p = c.page(customerMsgs + "?after=" + sent[6].ID)
	if len(p.Messages) != 0 || p.HasMore || !strings.Contains(string(mustBody(t, c, customerMsgs+"?after="+sent[6].ID)), `"messages":[]`) {
		t.Fatalf("after newest: %+v", p)
	}

	other := e.login("other@example.com", "O")
	_, foreign := other.send(customerMsgs, "not yours")
	for _, q := range []string{
		"?limit=0", "?limit=101", "?limit=abc", "?before=nope", "?after=nope",
		"?before=" + sent[1].ID + "&after=" + sent[0].ID,
		"?before=" + foreign.ID, "?after=" + foreign.ID,
		"?after=00000000-0000-4000-8000-000000000000",
	} {
		if st, code := c.errCode("GET", customerMsgs+q, nil); st != 422 || code != "validation" {
			t.Errorf("%s: %d %s", q, st, code)
		}
	}
	if p := c.page(customerMsgs + "?limit=100"); len(p.Messages) != 7 {
		t.Fatal("limit=100 rejected")
	}
}

func mustBody(t *testing.T, c *client, path string) []byte {
	t.Helper()
	_, b := c.request("GET", path, nil, nil)
	return b
}

func TestSendRateLimit(t *testing.T) {
	e := newEnv(t)
	c := e.login("spam@example.com", "S")
	for i := 0; i < chat.SendLimit; i++ {
		if st, _ := c.send(customerMsgs, "x"); st != 201 {
			t.Fatalf("send %d: %d", i, st)
		}
	}
	var out struct {
		Error struct{ Code string }
	}
	if st := c.call("POST", customerMsgs, map[string]string{"body": "x", "clientId": newClientID()}, &out); st != 429 || out.Error.Code != "rate_limited" {
		t.Fatalf("21st send: %d %+v", st, out)
	}
	// Other users are unaffected.
	if st, _ := e.login("calm@example.com", "C").send(customerMsgs, "x"); st != 201 {
		t.Fatalf("other user: %d", st)
	}
}

func TestWebSocket(t *testing.T) {
	e := newEnv(t)
	anon := e.anon()
	if _, resp, err := anon.dial(testOrigin); err == nil || resp == nil || resp.StatusCode != 401 {
		t.Fatalf("unauthenticated dial: err=%v resp=%v", err, resp)
	}
	alice := e.login("alice@example.com", "Alice")
	if _, resp, err := alice.dial("https://evil.com"); err == nil || resp == nil || resp.StatusCode != 403 {
		t.Fatalf("foreign origin dial: err=%v resp=%v", err, resp)
	}
	if _, resp, err := alice.dial(""); err == nil || resp == nil || resp.StatusCode != 403 {
		t.Fatalf("no origin dial: err=%v resp=%v", err, resp)
	}
	bob := e.login("bob@example.com", "Bob")
	agent := e.login("agent@lqz.test", "Agent")
	aliceWS, bobWS, agentWS := alice.listen(), bob.listen(), agent.listen()

	st, m := alice.send(customerMsgs, "hi support")
	if st != 201 {
		t.Fatalf("send: %d", st)
	}
	for name, conn := range map[string]*wsConn{"alice": aliceWS, "agent": agentWS} {
		ev := readType(t, conn, "message.created")
		if ev.Message == nil || ev.Message.ID != m.ID ||
			ev.Message.ClientID == nil || *ev.Message.ClientID != *m.ClientID || ev.Message.Body != "hi support" {
			t.Fatalf("%s event: %+v", name, ev)
		}
	}
	// Bob must not receive Alice's message or conversation: his first events are his own.
	_, bm := bob.send(customerMsgs, "bob here")
	if ev := readType(t, bobWS, "message.created"); ev.Message.ID != bm.ID {
		t.Fatalf("bob event: %+v", ev)
	}
	if ev := readType(t, bobWS, "conversation.updated"); ev.Conversation.Customer.ID != bob.user.ID {
		t.Fatalf("bob update: %+v", ev)
	}
	// Agent replies reach the customer.
	_, reply := agent.send(agentMsgs(alice.conversation().ID), "hello alice")
	if ev := readType(t, aliceWS, "message.created"); ev.Message.ID != reply.ID || ev.Message.Sender.Role != "agent" {
		t.Fatalf("alice reply event: %+v", ev)
	}
	// Application-level ping.
	if err := aliceWS.Write(context.Background(), websocket.MessageText, []byte(`{"type":"ping"}`)); err != nil {
		t.Fatal(err)
	}
	readType(t, aliceWS, "pong")
}

func TestWebSocketIdleTimeout(t *testing.T) {
	e := newEnv(t)
	e.app.Hub.PingInterval = 50 * time.Millisecond
	e.app.Hub.WriteTimeout = 50 * time.Millisecond
	e.app.Hub.IdleTimeout = 200 * time.Millisecond
	// A client that keeps reading answers protocol pings and stays connected.
	live := e.login("live@example.com", "L").mustDial()
	live.CloseRead(context.Background())
	// This client never reads, so it never answers protocol pings and is dropped.
	idle := e.login("idle@example.com", "I").mustDial()
	waitFor(t, func() bool { return e.app.Hub.Count() == 1 })
	time.Sleep(400 * time.Millisecond) // well past the idle timeout
	if e.app.Hub.Count() != 1 {
		t.Fatal("responsive client was dropped")
	}
	idle.CloseNow()
}

func TestGracefulShutdown(t *testing.T) {
	e := newEnv(t)
	c := e.login("shut@example.com", "S")
	app := NewApp(e.app.Cfg, e.app.Pool, e.app.Store, e.app.Log)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- Run(ctx, ln, app, 5*time.Second) }()

	// Point the test client at the new server.
	c.e = &env{t: t, app: app, srv: &httptest.Server{URL: "http://" + ln.Addr().String()}}
	var me struct{ User users.User }
	if st := c.call("GET", "/api/me", nil, &me); st != 200 {
		t.Fatalf("/me on Run server: %d", st)
	}
	conn, _, err := c.dial(testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()

	cancel()
	_, err = readEvent(t, conn, 5*time.Second)
	if st := websocket.CloseStatus(err); st != websocket.StatusGoingAway {
		t.Fatalf("close status %d (%v), want 1001", st, err)
	}
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("Run: %v", err)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("Run did not return")
	}
	if _, err := http.Get("http://" + ln.Addr().String() + "/healthz"); err == nil {
		t.Fatal("server still accepting after shutdown")
	}
}

// ---- Google sign-in (token endpoint faked) ----

func TestGoogleSignIn(t *testing.T) {
	var (
		mu     sync.Mutex
		claims map[string]any
	)
	tokenSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		if r.Form.Get("code") != "good-code" || r.Form.Get("code_verifier") == "" {
			http.Error(w, `{"error":"invalid_grant"}`, 400)
			return
		}
		mu.Lock()
		b, _ := json.Marshal(claims)
		mu.Unlock()
		enc := base64.RawURLEncoding.EncodeToString
		_ = json.NewEncoder(w).Encode(map[string]string{"id_token": enc([]byte(`{"alg":"RS256"}`)) + "." + enc(b) + ".sig"})
	}))
	defer tokenSrv.Close()

	e := newEnv(t, func(c *config.Config) {
		c.GoogleClientID, c.GoogleClientSecret, c.AgentEmails = "cid", "secret", []string{"boss@lqz.test"}
	})
	e.app.Google.TokenURL = tokenSrv.URL

	var cfg flags
	e.anon().call("GET", "/api/auth/config", nil, &cfg)
	if !cfg["google"] {
		t.Fatal("google not advertised")
	}

	signIn := func(c *client, redirect, email, sub string, mutate func(state string, nonce string) (string, string)) *http.Response {
		t.Helper()
		resp, _ := c.request("GET", "/api/auth/google/start?redirect="+url.QueryEscape(redirect), nil, nil)
		if resp.StatusCode != 302 {
			t.Fatalf("start: %d", resp.StatusCode)
		}
		loc, _ := url.Parse(resp.Header.Get("Location"))
		if loc.Host != "accounts.google.com" || loc.Query().Get("redirect_uri") != testOrigin+"/api/auth/google/callback" {
			t.Fatalf("start location: %s", loc)
		}
		state, nonce := loc.Query().Get("state"), loc.Query().Get("nonce")
		code := "good-code"
		if mutate != nil {
			state, code = mutate(state, nonce)
		}
		mu.Lock()
		claims = map[string]any{"iss": "https://accounts.google.com", "aud": "cid", "sub": sub, "email": email,
			"email_verified": true, "name": "G User", "picture": "https://lh3.googleusercontent.com/a",
			"nonce": nonce, "exp": time.Now().Add(time.Hour).Unix(), "iat": time.Now().Unix()}
		mu.Unlock()
		resp, _ = c.request("GET", "/api/auth/google/callback?state="+url.QueryEscape(state)+"&code="+code, nil, nil)
		return resp
	}

	c := e.anon()
	resp := signIn(c, "/chat?from=home", "Gamer@Gmail.com", "sub-1", nil)
	if resp.StatusCode != 302 || resp.Header.Get("Location") != "/chat?from=home" {
		t.Fatalf("callback: %d %s", resp.StatusCode, resp.Header.Get("Location"))
	}
	var me struct{ User users.User }
	if st := c.call("GET", "/api/me", nil, &me); st != 200 || me.User.Email != "gamer@gmail.com" || me.User.Role != "customer" ||
		me.User.AvatarURL == nil || me.User.Name != "G User" {
		t.Fatalf("me after google: %d %+v", st, me.User)
	}
	if n := count(t, e, `SELECT count(*) FROM users WHERE google_sub = 'sub-1'`); n != 1 {
		t.Fatal("user not stored by sub")
	}
	// Same sub again → same user; allowlisted email → agent; open redirect is neutralised.
	resp = signIn(e.anon(), "//evil.com", "gamer@gmail.com", "sub-1", nil)
	if resp.Header.Get("Location") != "/chat" {
		t.Fatalf("unsafe redirect: %s", resp.Header.Get("Location"))
	}
	boss := e.anon()
	signIn(boss, "/chat", "boss@lqz.test", "sub-2", nil)
	boss.call("GET", "/api/me", nil, &me)
	if me.User.Role != "agent" {
		t.Fatalf("allowlisted google user role: %s", me.User.Role)
	}
	if n := count(t, e, `SELECT count(*) FROM users`); n != 2 {
		t.Fatalf("users = %d", n)
	}

	// Failures redirect to /chat?auth_error=1 and create no session.
	for name, mutate := range map[string]func(string, string) (string, string){
		"bad state": func(s, n string) (string, string) { return "wrong", "good-code" },
		"bad code":  func(s, n string) (string, string) { return s, "bad-code" },
	} {
		bad := e.anon()
		resp := signIn(bad, "/chat", "x@gmail.com", "sub-x", mutate)
		if resp.StatusCode != 302 || resp.Header.Get("Location") != auth.AuthErrorRedirect(auth.AppWeb) {
			t.Errorf("%s: %d %s", name, resp.StatusCode, resp.Header.Get("Location"))
		}
		if st, _ := bad.errCode("GET", "/api/me", nil); st != 401 {
			t.Errorf("%s: signed in anyway", name)
		}
	}
	// Callback without the flow cookie.
	resp, _ = e.anon().request("GET", "/api/auth/google/callback?state=x&code=good-code", nil, nil)
	if resp.Header.Get("Location") != auth.AuthErrorRedirect(auth.AppWeb) {
		t.Errorf("no cookie: %s", resp.Header.Get("Location"))
	}

	// Google disabled → 404.
	off := newEnv(t)
	if st, _ := off.anon().errCode("GET", "/api/auth/google/start", nil); st != 404 {
		t.Errorf("disabled google start: %d", st)
	}
}

// flags decodes the boolean fields of /api/auth/config (supportName is checked separately).
type flags map[string]bool

func (f *flags) UnmarshalJSON(b []byte) error {
	var raw map[string]any
	if err := json.Unmarshal(b, &raw); err != nil {
		return err
	}
	*f = flags{}
	for k, v := range raw {
		if bv, ok := v.(bool); ok {
			(*f)[k] = bv
		}
	}
	return nil
}

package server

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	"lqz/api/internal/auth"
	"lqz/api/internal/chat"
	"lqz/api/internal/config"
	"lqz/api/internal/users"
)

// Tests for docs/api/agent-v1.md (inbox, assignment, read markers, typing, presence).

func convPath(id, action string) string {
	p := "/api/agent/conversations/" + id
	if action != "" {
		p += "/" + action
	}
	return p
}

type inbox struct {
	Conversations []chat.Conversation
	NextCursor    *string
}

func (c *client) inbox(query string) inbox {
	c.e.t.Helper()
	var out inbox
	if st := c.call("GET", "/api/agent/conversations"+query, nil, &out); st != 200 {
		c.e.t.Fatalf("inbox %s: %d", query, st)
	}
	return out
}

func (c *client) agentConv(id string) chat.Conversation {
	c.e.t.Helper()
	var out struct{ Conversation chat.Conversation }
	if st := c.call("GET", convPath(id, ""), nil, &out); st != 200 {
		c.e.t.Fatalf("conversation %s: %d", id, st)
	}
	return out.Conversation
}

// act POSTs an agent action and returns the conversation.
func (c *client) act(id, action string, body any) chat.Conversation {
	c.e.t.Helper()
	var out struct{ Conversation chat.Conversation }
	if body == nil {
		body = map[string]any{}
	}
	if st := c.call("POST", convPath(id, action), body, &out); st != 200 {
		c.e.t.Fatalf("%s %s: %d", action, id, st)
	}
	return out.Conversation
}

func (c *client) read(path, messageID string) int {
	c.e.t.Helper()
	return c.call("POST", path, map[string]string{"messageId": messageID}, nil)
}

func names(cs []chat.Conversation) string {
	var s []string
	for _, c := range cs {
		s = append(s, c.Customer.Name)
	}
	return strings.Join(s, ",")
}

func TestInboxViewsSearchAndPagination(t *testing.T) {
	e := newEnv(t)
	e.app.Users = users.NewService(e.app.Pool, []string{"agent@lqz.test", "agent2@lqz.test"})
	agent := e.loginFresh("agent@lqz.test", "Agent")
	agent2 := e.loginFresh("agent2@lqz.test", "Agent Two")

	// Seven customers with messages (c0 oldest activity … c6 newest) and one without.
	var custs []*client
	convs := map[string]string{}
	for i := 0; i < 7; i++ {
		c := e.loginFresh(fmt.Sprintf("c%d@example.com", i), fmt.Sprintf("Cust%d", i))
		if st, _ := c.send(customerMsgs, "hi"); st != 201 {
			t.Fatalf("send: %d", st)
		}
		custs = append(custs, c)
		convs[c.user.Name] = c.conversation().ID
	}
	e.loginFresh("silent@example.com", "Silent").conversation()
	special := e.loginFresh("odd_100%@example.com", "Percent Guy")
	special.send(customerMsgs, "hi")
	convs["Percent Guy"] = special.conversation().ID

	agent.act(convs["Cust1"], "assign", map[string]any{"agentId": agent.user.ID})
	agent.act(convs["Cust2"], "assign", map[string]any{"agentId": agent2.user.ID})
	// A closed conversation still appears in every view (the inbox no longer filters by status).
	agent.act(convs["Cust3"], "close", nil)
	// The team has read Cust5: it leaves the unread view.
	c5 := agent.agentConv(convs["Cust5"])
	agent.read(convPath(c5.ID, "read"), c5.LastMessage.ID)

	const everyone = "Percent Guy,Cust6,Cust5,Cust4,Cust3,Cust2,Cust1,Cust0"
	if got := names(agent.inbox("").Conversations); got != everyone {
		t.Fatalf("all: %s", got)
	}
	if got := names(agent.inbox("?view=all").Conversations); got != everyone {
		t.Fatalf("view=all: %s", got)
	}
	if got := names(agent.inbox("?view=unread").Conversations); got != "Percent Guy,Cust6,Cust4,Cust3,Cust2,Cust1,Cust0" {
		t.Fatalf("unread: %s", got)
	}
	if got := names(agent.inbox("?view=unassigned").Conversations); got != "Percent Guy,Cust6,Cust5,Cust4,Cust3,Cust0" {
		t.Fatalf("unassigned: %s", got)
	}
	if got := names(agent.inbox("?view=mine").Conversations); got != "Cust1" {
		t.Fatalf("mine: %s", got)
	}
	if got := names(agent2.inbox("?view=mine").Conversations); got != "Cust2" {
		t.Fatalf("agent2 mine: %s", got)
	}
	// Search: name or email, case-insensitive, contains; LIKE wildcards are literal.
	for q, want := range map[string]string{
		"cust5":            "Cust5",
		"C5@EXAMPLE":       "Cust5",
		"%":                "Percent Guy",
		"_":                "Percent Guy",
		"nobody":           "",
		"example.com":      everyone,
		"  cust6  ":        "Cust6",
		"c3@example.com":   "Cust3",
		"odd_100%@example": "Percent Guy",
	} {
		if got := names(agent.inbox("?q=" + url.QueryEscape(q)).Conversations); got != want {
			t.Errorf("q=%q: %q, want %q", q, got, want)
		}
	}
	if got := names(agent.inbox("?view=unread&q=c5").Conversations); got != "" {
		t.Errorf("unread + q: %s", got)
	}

	// Keyset pagination: every page is ordered, no duplicates or gaps.
	collect := func(query string, limit int) []string {
		var all []string
		cursor := ""
		for pages := 0; ; pages++ {
			if pages > 20 {
				t.Fatal("pagination does not terminate")
			}
			q := fmt.Sprintf("?limit=%d%s", limit, query)
			if cursor != "" {
				q += "&cursor=" + url.QueryEscape(cursor)
			}
			p := agent.inbox(q)
			if len(p.Conversations) > limit {
				t.Fatalf("page larger than limit: %d", len(p.Conversations))
			}
			for _, c := range p.Conversations {
				all = append(all, c.Customer.Name)
			}
			if p.NextCursor == nil {
				return all
			}
			cursor = *p.NextCursor
		}
	}
	full := strings.Split(names(agent.inbox("").Conversations), ",")
	for _, limit := range []int{1, 2, 3, 8} {
		if got := collect("", limit); !slices.Equal(got, full) {
			t.Errorf("limit %d pages: %v, want %v", limit, got, full)
		}
	}
	if got := collect("&view=unassigned&q=cust", 2); strings.Join(got, ",") != "Cust6,Cust5,Cust4,Cust3,Cust0" {
		t.Errorf("filtered pages: %v", got)
	}
	if p := agent.inbox("?limit=8"); p.NextCursor != nil {
		t.Error("exact last page has a next cursor")
	}

	// Activity during pagination moves a conversation to the top: it is not repeated.
	p1 := agent.inbox("?limit=3")
	custs[6].send(customerMsgs, "again") // Cust6 is on page 1
	seen := map[string]bool{}
	for _, c := range p1.Conversations {
		seen[c.ID] = true
	}
	cursor := p1.NextCursor
	for cursor != nil {
		p := agent.inbox("?limit=3&cursor=" + url.QueryEscape(*cursor))
		for _, c := range p.Conversations {
			if seen[c.ID] {
				t.Fatalf("duplicate across pages: %s", c.Customer.Name)
			}
			seen[c.ID] = true
		}
		cursor = p.NextCursor
	}
	if len(seen) != 8 {
		t.Fatalf("gap: saw %d conversations", len(seen))
	}

	for _, bad := range []string{"?view=open", "?view=closed", "?limit=0", "?limit=101", "?cursor=nope", "?cursor=" + url.QueryEscape("MTIz"),
		"?q=" + strings.Repeat("x", 201)} {
		if st, code := agent.errCode("GET", "/api/agent/conversations"+bad, nil); st != 422 || code != "validation" {
			t.Errorf("%s: %d %s", bad, st, code)
		}
	}

	// Counts: conversations with messages, open or closed.
	var counts chat.InboxCounts
	if st := agent.call("GET", "/api/agent/conversations/counts", nil, &counts); st != 200 {
		t.Fatalf("counts: %d", st)
	}
	if counts != (chat.InboxCounts{All: 8, Unassigned: 6, Mine: 1, Unread: 7}) {
		t.Fatalf("counts: %+v", counts)
	}
	// Reading one and replying to another lowers unread.
	c0 := agent.agentConv(convs["Cust0"])
	agent.read(convPath(c0.ID, "read"), c0.LastMessage.ID)
	agent.send(agentMsgs(convs["Cust4"]), "hello") // auto-assigns to agent and reads
	agent2.call("GET", "/api/agent/conversations/counts", nil, &counts)
	if counts != (chat.InboxCounts{All: 8, Unassigned: 5, Mine: 1, Unread: 5}) {
		t.Fatalf("counts after read/reply (agent2): %+v", counts)
	}

	// Customers cannot reach any of it.
	for _, p := range []string{"/api/agent/conversations", "/api/agent/conversations/counts", convPath(convs["Cust0"], ""),
		"/api/agent/agents", "/api/agent/customers/" + custs[0].user.ID} {
		if st, code := custs[0].errCode("GET", p, nil); st != 403 || code != "forbidden" {
			t.Errorf("customer GET %s: %d %s", p, st, code)
		}
	}
}

func TestConversationShapeAndGet(t *testing.T) {
	e := newEnv(t)
	cust := e.login("shape@example.com", "Shape")
	conv := cust.conversation()
	if conv.AssignedAgent != nil || conv.LastMessage != nil || conv.UnreadCount != 0 || conv.ClosedAt != nil ||
		conv.CustomerLastReadMessageID != nil || conv.AgentLastReadMessageID != nil {
		t.Fatalf("fresh conversation: %+v", conv)
	}
	// Null fields are present in the JSON (not omitted).
	_, body := cust.request("GET", "/api/chat/conversation", nil, nil)
	for _, k := range []string{`"assignedAgent":null`, `"lastMessage":null`, `"closedAt":null`, `"unreadCount":0`,
		`"customerLastReadMessageId":null`, `"agentLastReadMessageId":null`} {
		if !strings.Contains(string(body), k) {
			t.Errorf("missing %s in %s", k, body)
		}
	}
	_, m := cust.send(customerMsgs, "first")
	agent := e.login("agent@lqz.test", "Agent")
	got := agent.agentConv(conv.ID)
	if got.LastMessage == nil || got.LastMessage.ID != m.ID || got.LastMessage.Sender.ID != cust.user.ID ||
		got.LastMessage.ConversationID != conv.ID || got.UnreadCount != 1 || got.Customer.Email != "shape@example.com" ||
		got.CustomerLastReadMessageID == nil || *got.CustomerLastReadMessageID != m.ID {
		t.Fatalf("agent view: %+v", got)
	}
	for _, id := range []string{"00000000-0000-4000-8000-000000000000", "nope"} {
		if st, code := agent.errCode("GET", convPath(id, ""), nil); st != 404 || code != "not_found" {
			t.Errorf("GET %s: %d %s", id, st, code)
		}
	}
}

func TestAssign(t *testing.T) {
	e := newEnv(t)
	cust := e.login("a@example.com", "A")
	cust.send(customerMsgs, "help")
	conv := cust.conversation()
	agent := e.login("agent@lqz.test", "Agent")

	got := agent.act(conv.ID, "assign", map[string]any{"agentId": strings.ToUpper(agent.user.ID)})
	if got.AssignedAgent == nil || got.AssignedAgent.ID != agent.user.ID || got.AssignedAgent.Name != "Agent" {
		t.Fatalf("assigned: %+v", got.AssignedAgent)
	}
	if again := agent.act(conv.ID, "assign", map[string]any{"agentId": agent.user.ID}); again.AssignedAgent.ID != agent.user.ID {
		t.Fatal("re-assign changed assignee")
	}
	for name, body := range map[string]any{
		"customer target": map[string]any{"agentId": cust.user.ID},
		"unknown target":  map[string]any{"agentId": "00000000-0000-4000-8000-000000000000"},
		"malformed":       map[string]any{"agentId": "x"},
		"missing":         map[string]any{},
		"number":          map[string]any{"agentId": 5},
	} {
		st, code := agent.errCode("POST", convPath(conv.ID, "assign"), body)
		if name == "number" {
			if st != 400 {
				t.Errorf("%s: %d %s", name, st, code)
			}
			continue
		}
		if st != 422 || code != "validation" {
			t.Errorf("%s: %d %s", name, st, code)
		}
	}
	if st, _ := agent.errCode("POST", convPath("00000000-0000-4000-8000-000000000000", "assign"), map[string]any{"agentId": nil}); st != 404 {
		t.Errorf("unknown conversation: %d", st)
	}
	if st, code := cust.errCode("POST", convPath(conv.ID, "assign"), map[string]any{"agentId": nil}); st != 403 || code != "forbidden" {
		t.Errorf("customer assign: %d %s", st, code)
	}
	if got := agent.act(conv.ID, "assign", map[string]any{"agentId": nil}); got.AssignedAgent != nil {
		t.Fatalf("unassign: %+v", got.AssignedAgent)
	}
}

func TestCloseReopenAndAutoRules(t *testing.T) {
	e := newEnv(t)
	cust := e.login("cr@example.com", "CR")
	cust.send(customerMsgs, "hi")
	conv := cust.conversation()
	agent := e.login("agent@lqz.test", "Agent")
	e.app.Users = users.NewService(e.app.Pool, []string{"agent@lqz.test", "other@lqz.test"})
	other := e.login("other@lqz.test", "Other")

	// Auto-assign on the first agent reply only.
	agent.send(agentMsgs(conv.ID), "hello")
	if c := agent.agentConv(conv.ID); c.AssignedAgent == nil || c.AssignedAgent.ID != agent.user.ID {
		t.Fatalf("auto-assign: %+v", c.AssignedAgent)
	}
	other.send(agentMsgs(conv.ID), "me too")
	if c := agent.agentConv(conv.ID); c.AssignedAgent.ID != agent.user.ID {
		t.Fatal("reply by another agent stole the assignment")
	}

	closed := agent.act(conv.ID, "close", nil)
	if closed.Status != "closed" || closed.ClosedAt == nil {
		t.Fatalf("close: %+v", closed)
	}
	if again := agent.act(conv.ID, "close", nil); again.Status != "closed" || !again.ClosedAt.Equal(*closed.ClosedAt) {
		t.Fatalf("close is not idempotent: %+v", again)
	}
	if n := count(t, e, `SELECT count(*) FROM conversations WHERE closed_by = $1`, agent.user.ID); n != 1 {
		t.Fatalf("closed_by not recorded")
	}
	// Agent replies do not reopen.
	agent.send(agentMsgs(conv.ID), "anything else?")
	if c := agent.agentConv(conv.ID); c.Status != "closed" {
		t.Fatal("agent reply reopened")
	}
	reopened := agent.act(conv.ID, "reopen", nil)
	if reopened.Status != "open" || reopened.ClosedAt != nil {
		t.Fatalf("reopen: %+v", reopened)
	}
	if again := agent.act(conv.ID, "reopen", nil); again.Status != "open" {
		t.Fatal("reopen not idempotent")
	}
	// A customer message reopens a closed conversation and keeps the assignee.
	agent.act(conv.ID, "close", nil)
	cust.send(customerMsgs, "one more thing")
	c := cust.conversation()
	if c.Status != "open" || c.ClosedAt != nil || c.AssignedAgent == nil || c.AssignedAgent.ID != agent.user.ID {
		t.Fatalf("auto-reopen: %+v", c)
	}
	// Unassigned stays unassigned when reopened by the customer.
	agent.act(conv.ID, "assign", map[string]any{"agentId": nil})
	agent.act(conv.ID, "close", nil)
	cust.send(customerMsgs, "hello?")
	if c := cust.conversation(); c.Status != "open" || c.AssignedAgent != nil {
		t.Fatalf("auto-reopen unassigned: %+v", c)
	}
	for _, action := range []string{"close", "reopen"} {
		if st, _ := cust.errCode("POST", convPath(conv.ID, action), nil); st != 403 {
			t.Errorf("customer %s: %d", action, st)
		}
		if st, _ := agent.errCode("POST", convPath("nope", action), nil); st != 404 {
			t.Errorf("%s unknown: %d", action, st)
		}
	}
}

func TestReadMarkersAndUnreadCounts(t *testing.T) {
	e := newEnv(t)
	cust := e.login("r@example.com", "R")
	agent := e.login("agent@lqz.test", "Agent")
	const custRead = "/api/chat/conversation/read"

	var cm []chat.Message
	for i := 0; i < 3; i++ {
		_, m := cust.send(customerMsgs, fmt.Sprintf("c%d", i))
		cm = append(cm, m)
	}
	conv := cust.conversation()
	agentRead := convPath(conv.ID, "read")
	// Sender's own message advances their side's marker.
	if conv.CustomerLastReadMessageID == nil || *conv.CustomerLastReadMessageID != cm[2].ID || conv.UnreadCount != 0 {
		t.Fatalf("customer after sending: %+v", conv)
	}
	if c := agent.agentConv(conv.ID); c.UnreadCount != 3 || c.AgentLastReadMessageID != nil {
		t.Fatalf("agent unread: %+v", c)
	}
	// Agent reads up to the second message.
	if st := agent.read(agentRead, cm[1].ID); st != 204 {
		t.Fatalf("agent read: %d", st)
	}
	if c := agent.agentConv(conv.ID); c.UnreadCount != 1 || *c.AgentLastReadMessageID != cm[1].ID {
		t.Fatalf("after read: %+v", c)
	}
	// Backwards is accepted but changes nothing.
	if st := agent.read(agentRead, cm[0].ID); st != 204 {
		t.Fatalf("older read: %d", st)
	}
	if c := agent.agentConv(conv.ID); *c.AgentLastReadMessageID != cm[1].ID {
		t.Fatal("marker moved backwards")
	}
	// Agent replies: their marker jumps to the reply; customer has 1 unread.
	_, r1 := agent.send(agentMsgs(conv.ID), "reply 1")
	_, r2 := agent.send(agentMsgs(conv.ID), "reply 2")
	if c := agent.agentConv(conv.ID); c.UnreadCount != 0 || *c.AgentLastReadMessageID != r2.ID {
		t.Fatalf("agent after reply: %+v", c)
	}
	if c := cust.conversation(); c.UnreadCount != 2 {
		t.Fatalf("customer unread after replies: %+v", c)
	}
	if st := cust.read(custRead, r1.ID); st != 204 {
		t.Fatalf("customer read: %d", st)
	}
	if c := cust.conversation(); c.UnreadCount != 1 || *c.CustomerLastReadMessageID != r1.ID {
		t.Fatalf("customer after read: %+v", c)
	}
	// Reading one's own older message does not move the marker backwards.
	cust.read(custRead, cm[0].ID)
	if c := cust.conversation(); *c.CustomerLastReadMessageID != r1.ID {
		t.Fatal("customer marker moved backwards")
	}
	cust.read(custRead, r2.ID)
	if c := cust.conversation(); c.UnreadCount != 0 {
		t.Fatalf("customer unread after reading all: %d", c.UnreadCount)
	}
	// Inbox list carries the agent-side count.
	cust.send(customerMsgs, "new")
	if p := agent.inbox(""); len(p.Conversations) != 1 || p.Conversations[0].UnreadCount != 1 {
		t.Fatalf("inbox unread: %+v", p.Conversations)
	}

	// Message must belong to the conversation.
	other := e.login("other@example.com", "O")
	_, foreign := other.send(customerMsgs, "mine")
	for name, id := range map[string]string{"foreign": foreign.ID, "unknown": "00000000-0000-4000-8000-000000000000", "malformed": "x", "empty": ""} {
		if st, code := cust.errCode("POST", custRead, map[string]string{"messageId": id}); st != 422 || code != "validation" {
			t.Errorf("customer read %s: %d %s", name, st, code)
		}
		if st, code := agent.errCode("POST", agentRead, map[string]string{"messageId": id}); st != 422 || code != "validation" {
			t.Errorf("agent read %s: %d %s", name, st, code)
		}
	}
	if st, _ := agent.errCode("POST", convPath("nope", "read"), map[string]string{"messageId": cm[0].ID}); st != 404 {
		t.Errorf("agent read unknown conversation: %d", st)
	}
	if st, _ := agent.errCode("POST", custRead, map[string]string{"messageId": cm[0].ID}); st != 403 {
		t.Errorf("agent on customer read: %d", st)
	}
	if st, _ := cust.errCode("POST", agentRead, map[string]string{"messageId": cm[0].ID}); st != 403 {
		t.Errorf("customer on agent read: %d", st)
	}
}

func TestConversationUpdatedEvents(t *testing.T) {
	e := newEnv(t)
	cust := e.login("ev@example.com", "Ev")
	bystander := e.login("by@example.com", "By")
	agent := e.login("agent@lqz.test", "Agent")
	e.app.Users = users.NewService(e.app.Pool, []string{"agent@lqz.test", "agent2@lqz.test"})
	agent2 := e.login("agent2@lqz.test", "Agent2")
	cust.conversation()
	custWS, byWS, agentWS, agent2WS := cust.listen(), bystander.listen(), agent.listen(), agent2.listen()

	expect := func(what string, wantCust, wantAgent int, check func(chat.Conversation) bool) {
		t.Helper()
		ev := readType(t, custWS, "conversation.updated")
		if ev.Conversation.UnreadCount != wantCust || !check(*ev.Conversation) {
			t.Fatalf("%s: customer got %+v", what, ev.Conversation)
		}
		for _, ws := range []*wsConn{agentWS, agent2WS} {
			ev := readType(t, ws, "conversation.updated")
			if ev.Conversation.UnreadCount != wantAgent || !check(*ev.Conversation) {
				t.Fatalf("%s: agent got %+v", what, ev.Conversation)
			}
		}
	}
	anyConv := func(chat.Conversation) bool { return true }

	_, m1 := cust.send(customerMsgs, "hello")
	expect("customer message", 0, 1, func(c chat.Conversation) bool { return c.LastMessage != nil && c.LastMessage.ID == m1.ID })
	cust.send(customerMsgs, "anyone?")
	expect("second customer message", 0, 2, anyConv)
	conv := cust.conversation()

	_, r := agent.send(agentMsgs(conv.ID), "hi there")
	expect("agent reply", 1, 0, func(c chat.Conversation) bool {
		return c.AssignedAgent != nil && c.AssignedAgent.ID == agent.user.ID && c.LastMessage.ID == r.ID
	})
	cust.read("/api/chat/conversation/read", r.ID)
	expect("customer read", 0, 0, func(c chat.Conversation) bool {
		return c.CustomerLastReadMessageID != nil && *c.CustomerLastReadMessageID == r.ID
	})
	// Not moved → no event.
	cust.read("/api/chat/conversation/read", m1.ID)
	noEvent(t, custWS, "conversation.updated", 200*time.Millisecond)

	agent.act(conv.ID, "assign", map[string]any{"agentId": agent2.user.ID})
	expect("assign", 0, 0, func(c chat.Conversation) bool { return c.AssignedAgent.ID == agent2.user.ID })
	agent.act(conv.ID, "close", nil)
	expect("close", 0, 0, func(c chat.Conversation) bool { return c.Status == "closed" })
	agent.act(conv.ID, "close", nil) // no-op: no event
	noEvent(t, agentWS, "conversation.updated", 200*time.Millisecond)
	agent.act(conv.ID, "reopen", nil)
	expect("reopen", 0, 0, func(c chat.Conversation) bool { return c.Status == "open" })
	cust.send(customerMsgs, "thanks")
	expect("message after read", 0, 1, anyConv)
	agent.read(convPath(conv.ID, "read"), cust.conversation().LastMessage.ID)
	expect("agent read", 0, 0, anyConv)

	// Another customer never sees this conversation.
	noEvent(t, byWS, "conversation.updated", 200*time.Millisecond)
}

// typingFrame sends a client typing frame.
func typingFrame(t *testing.T, conn *wsConn, frame string) {
	t.Helper()
	if err := conn.Write(context.Background(), websocket.MessageText, []byte(frame)); err != nil {
		t.Fatal(err)
	}
}

func TestTyping(t *testing.T) {
	e := newEnv(t)
	alice := e.login("alice@example.com", "Alice")
	bob := e.login("bob@example.com", "Bob")
	agent := e.login("agent@lqz.test", "Agent")
	e.app.Users = users.NewService(e.app.Pool, []string{"agent@lqz.test", "agent2@lqz.test"})
	agent2 := e.login("agent2@lqz.test", "Agent2")
	aliceConv, bobConv := alice.conversation(), bob.conversation()
	aliceWS, bobWS, agentWS, agent2WS := alice.listen(), bob.listen(), agent.listen(), agent2.listen()
	aliceWS2 := alice.listen() // a second tab of the same customer

	// Customer typing → all agents, with the customer's own conversation even if they name another.
	typingFrame(t, aliceWS, `{"type":"typing","conversationId":"`+bobConv.ID+`","isTyping":true}`)
	for _, ws := range []*wsConn{agentWS, agent2WS} {
		ev := readType(t, ws, "typing")
		if ev.ConversationID != aliceConv.ID || !ev.IsTyping || ev.User == nil || ev.User.ID != alice.user.ID ||
			ev.User.Name != "Alice" || ev.User.Role != "customer" {
			t.Fatalf("agent got %+v", ev)
		}
	}
	// Agent typing → that customer and the other agents; never to the sender or other customers.
	typingFrame(t, agentWS, `{"type":"typing","conversationId":"`+strings.ToUpper(aliceConv.ID)+`","isTyping":false}`)
	for _, ws := range []*wsConn{aliceWS, aliceWS2, agent2WS} {
		ev := readType(t, ws, "typing")
		if ev.ConversationID != aliceConv.ID || ev.IsTyping || ev.User.ID != agent.user.ID || ev.User.Role != "agent" {
			t.Fatalf("got %+v", ev)
		}
	}
	// Dropped: agent without/with unknown/malformed conversationId, missing isTyping, wrong types.
	// (Fresh sockets, at most two frames each, so the rate limit is not what drops them.)
	for _, pair := range [][2]string{
		{`{"type":"typing","isTyping":true}`, `{"type":"typing","conversationId":"00000000-0000-4000-8000-000000000000","isTyping":true}`},
		{`{"type":"typing","conversationId":"nope","isTyping":true}`, `{"type":"typing","conversationId":"` + aliceConv.ID + `"}`},
		{`{"type":"typing","conversationId":"` + aliceConv.ID + `","isTyping":"yes"}`, `{"type":"typing",`},
	} {
		ws := agent.listen()
		typingFrame(t, ws, pair[0])
		typingFrame(t, ws, pair[1])
	}
	for _, ws := range []*wsConn{aliceWS, bobWS, agent2WS, agentWS} {
		noEvent(t, ws, "typing", 150*time.Millisecond)
	}
	// Customers' typing never reaches other customers or their own tabs.
	typingFrame(t, aliceWS, `{"type":"typing","isTyping":true}`)
	readType(t, agentWS, "typing")
	for _, ws := range []*wsConn{bobWS, aliceWS, aliceWS2} {
		noEvent(t, ws, "typing", 150*time.Millisecond)
	}

	// Rate limit: at most 2 frames per second per connection; excess dropped silently.
	for i := 0; i < 6; i++ {
		typingFrame(t, bobWS, `{"type":"typing","isTyping":true}`)
	}
	got := 0
	for timeout := time.After(400 * time.Millisecond); ; {
		var ev wsEvent
		select {
		case ev = <-agentWS.events:
		case <-timeout:
		}
		if ev.Type == "" {
			break
		}
		if ev.Type == "typing" {
			got++
		}
	}
	if got != 2 {
		t.Fatalf("delivered %d typing frames, want 2", got)
	}
	// The connection is still usable after excess frames.
	typingFrame(t, bobWS, `{"type":"ping"}`)
	readType(t, bobWS, "pong")
}

func TestPresenceAndStatus(t *testing.T) {
	e := newEnv(t)
	e.app.Hub.PresenceDebounce = 300 * time.Millisecond
	status := func(c *client) bool {
		t.Helper()
		var out map[string]bool
		if st := c.call("GET", "/api/chat/status", nil, &out); st != 200 {
			t.Fatalf("status: %d", st)
		}
		return out["agentsOnline"]
	}
	anon := e.anon()
	if status(anon) {
		t.Fatal("agents online with no sockets")
	}
	_, body := anon.request("GET", "/api/chat/status", nil, nil)
	if strings.TrimSpace(string(body)) != `{"agentsOnline":false}` {
		t.Fatalf("status body: %s", body)
	}
	cust := e.login("p@example.com", "P")
	agent := e.login("agent@lqz.test", "Agent")
	e.app.Users = users.NewService(e.app.Pool, []string{"agent@lqz.test", "agent2@lqz.test"})
	agent2 := e.login("agent2@lqz.test", "Agent2")
	custWS := cust.listen()

	agentWS := agent.listen()
	if ev := readType(t, custWS, "presence"); ev.AgentsOnline == nil || !*ev.AgentsOnline {
		t.Fatalf("customer presence: %+v", ev)
	}
	if ev := readType(t, agentWS, "agent.presence"); ev.AgentID != agent.user.ID || !*ev.Online {
		t.Fatalf("own agent.presence: %+v", ev)
	}
	if !status(anon) || !status(cust) {
		t.Fatal("status not online")
	}
	agentsOnline := func() map[string]bool {
		var out struct{ Agents []users.AgentSummary }
		if st := agent.call("GET", "/api/agent/agents", nil, &out); st != 200 {
			t.Fatalf("agents: %d", st)
		}
		m := map[string]bool{}
		for _, a := range out.Agents {
			if a.Email == "" || a.Name == "" {
				t.Fatalf("agent summary: %+v", a)
			}
			m[a.ID] = a.Online
		}
		return m
	}
	if m := agentsOnline(); len(m) != 2 || !m[agent.user.ID] || m[agent2.user.ID] {
		t.Fatalf("agents: %v", m)
	}

	// Second agent: agents are told, customers are not (still online).
	agent2WS := agent2.listen()
	if ev := readType(t, agentWS, "agent.presence"); ev.AgentID != agent2.user.ID || !*ev.Online {
		t.Fatalf("agent2 online: %+v", ev)
	}
	// A second socket of the same agent announces nothing.
	extra := agent2.listen()
	noEvent(t, agentWS, "agent.presence", 100*time.Millisecond)
	extra.CloseNow()
	noEvent(t, agentWS, "agent.presence", 100*time.Millisecond)
	agent2WS.CloseNow()
	if ev := readType(t, agentWS, "agent.presence"); ev.AgentID != agent2.user.ID || *ev.Online {
		t.Fatalf("agent2 offline: %+v", ev)
	}
	noEvent(t, custWS, "presence", 100*time.Millisecond)

	// Last agent leaves and returns within the debounce: customers see nothing.
	agentWS.CloseNow()
	waitFor(t, func() bool { return !e.app.Hub.AgentsOnline() })
	if status(anon) {
		t.Fatal("status reports a disconnected agent")
	}
	agentWS = agent.listen()
	noEvent(t, custWS, "presence", 500*time.Millisecond)

	// Last agent leaves for good: customers are told after the debounce, not before.
	agentWS.CloseNow()
	waitFor(t, func() bool { return !e.app.Hub.AgentsOnline() })
	left := time.Now()
	ev := readType(t, custWS, "presence")
	if ev.AgentsOnline == nil || *ev.AgentsOnline {
		t.Fatalf("offline presence: %+v", ev)
	}
	if d := time.Since(left); d < 200*time.Millisecond {
		t.Fatalf("offline presence not debounced (%v)", d)
	}
	noEvent(t, custWS, "presence", 400*time.Millisecond)
	if m := agentsOnline(); m[agent.user.ID] {
		// agent is calling over HTTP only: no live socket.
		t.Fatalf("agents after disconnect: %v", m)
	}
}

func TestCustomerProfile(t *testing.T) {
	e := newEnv(t)
	cust := e.login("prof@example.com", "Prof")
	agent := e.login("agent@lqz.test", "Agent")
	type profile struct{ Customer chat.CustomerProfile }
	var p profile
	if st := agent.call("GET", "/api/agent/customers/"+cust.user.ID, nil, &p); st != 200 {
		t.Fatalf("profile: %d", st)
	}
	if p.Customer.ID != cust.user.ID || p.Customer.Email != "prof@example.com" || p.Customer.ConversationID != nil ||
		p.Customer.MessageCount != 0 || p.Customer.FirstMessageAt != nil || p.Customer.CreatedAt.IsZero() {
		t.Fatalf("profile without conversation: %+v", p.Customer)
	}
	_, first := cust.send(customerMsgs, "one")
	conv := cust.conversation()
	agent.send(agentMsgs(conv.ID), "two")
	agent.call("GET", "/api/agent/customers/"+cust.user.ID, nil, &p)
	if p.Customer.ConversationID == nil || *p.Customer.ConversationID != conv.ID || p.Customer.MessageCount != 2 ||
		p.Customer.FirstMessageAt == nil || !p.Customer.FirstMessageAt.Equal(first.CreatedAt) {
		t.Fatalf("profile: %+v", p.Customer)
	}
	for _, id := range []string{agent.user.ID, "00000000-0000-4000-8000-000000000000", "nope"} {
		if st, code := agent.errCode("GET", "/api/agent/customers/"+id, nil); st != 404 || code != "not_found" {
			t.Errorf("profile %s: %d %s", id, st, code)
		}
	}
}

func TestAdminOrigin(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	resp, _ := agent.request("POST", "/api/auth/logout", nil, map[string]string{"Origin": testAdminOrigin})
	if resp.StatusCode != 204 {
		t.Fatalf("admin-origin POST: %d", resp.StatusCode)
	}
	agent = e.login("agent@lqz.test", "Agent")
	conn, _, err := agent.dial(testAdminOrigin)
	if err != nil {
		t.Fatalf("admin-origin WebSocket: %v", err)
	}
	conn.CloseNow()
	for _, o := range []string{"http://127.0.0.1:3000", "http://localhost:3001", "https://127.0.0.1:3001", "https://evil.com"} {
		if resp, _ := agent.request("POST", "/api/auth/logout", nil, map[string]string{"Origin": o}); resp.StatusCode != 403 {
			t.Errorf("POST origin %s: %d", o, resp.StatusCode)
		}
		if _, resp, err := agent.dial(o); err == nil || resp == nil || resp.StatusCode != 403 {
			t.Errorf("WebSocket origin %s accepted", o)
		}
	}
}

func TestGoogleSignInAdminApp(t *testing.T) {
	var nonce string
	tokenSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		if r.Form.Get("code") != "good-code" || r.Form.Get("redirect_uri") != testAdminOrigin+"/api/auth/google/callback" {
			http.Error(w, `{"error":"invalid_grant"}`, 400)
			return
		}
		b, _ := json.Marshal(map[string]any{"iss": "https://accounts.google.com", "aud": "cid", "sub": "sub-a",
			"email": "agent@lqz.test", "email_verified": true, "name": "Agent", "nonce": nonce,
			"exp": time.Now().Add(time.Hour).Unix(), "iat": time.Now().Unix()})
		enc := base64.RawURLEncoding.EncodeToString
		_ = json.NewEncoder(w).Encode(map[string]string{"id_token": enc([]byte(`{"alg":"RS256"}`)) + "." + enc(b) + ".sig"})
	}))
	defer tokenSrv.Close()
	e := newEnv(t, func(c *config.Config) { c.GoogleClientID, c.GoogleClientSecret = "cid", "secret" })
	e.app.Google.TokenURL = tokenSrv.URL

	start := func(c *client, query string) url.Values {
		t.Helper()
		resp, _ := c.request("GET", "/api/auth/google/start"+query, nil, nil)
		if resp.StatusCode != 302 {
			t.Fatalf("start %s: %d", query, resp.StatusCode)
		}
		loc, _ := url.Parse(resp.Header.Get("Location"))
		return loc.Query()
	}
	// Default and app=web keep the website callback.
	for _, q := range []string{"", "?app=web"} {
		if got := start(e.anon(), q).Get("redirect_uri"); got != testOrigin+"/api/auth/google/callback" {
			t.Errorf("start %q redirect_uri: %s", q, got)
		}
	}
	if st, code := e.anon().errCode("GET", "/api/auth/google/start?app=evil", nil); st != 422 || code != "validation" {
		t.Errorf("unknown app: %d %s", st, code)
	}

	c := e.anon()
	q := start(c, "?app=admin&redirect="+url.QueryEscape("/conversations?x=1"))
	if q.Get("redirect_uri") != testAdminOrigin+"/api/auth/google/callback" {
		t.Fatalf("admin redirect_uri: %s", q.Get("redirect_uri"))
	}
	nonce = q.Get("nonce")
	resp, _ := c.request("GET", "/api/auth/google/callback?state="+url.QueryEscape(q.Get("state"))+"&code=good-code", nil, nil)
	if resp.StatusCode != 302 || resp.Header.Get("Location") != "/conversations?x=1" {
		t.Fatalf("admin callback: %d %s", resp.StatusCode, resp.Header.Get("Location"))
	}
	var me struct{ User users.User }
	if st := c.call("GET", "/api/me", nil, &me); st != 200 || me.User.Role != users.RoleAgent {
		t.Fatalf("admin sign-in: %d %+v", st, me.User)
	}
	// Unsafe redirect → admin root; failures → /?auth_error=1.
	c = e.anon()
	q = start(c, "?app=admin&redirect="+url.QueryEscape("//evil.com"))
	nonce = q.Get("nonce")
	resp, _ = c.request("GET", "/api/auth/google/callback?state="+url.QueryEscape(q.Get("state"))+"&code=good-code", nil, nil)
	if resp.Header.Get("Location") != "/" {
		t.Fatalf("admin unsafe redirect: %s", resp.Header.Get("Location"))
	}
	c = e.anon()
	q = start(c, "?app=admin")
	resp, _ = c.request("GET", "/api/auth/google/callback?state=wrong&code=good-code", nil, nil)
	if resp.Header.Get("Location") != auth.AuthErrorRedirect(auth.AppAdmin) || resp.Header.Get("Location") != "/?auth_error=1" {
		t.Fatalf("admin failure: %s", resp.Header.Get("Location"))
	}
}

func TestCustomerPresenceForAgents(t *testing.T) {
	e := newEnv(t)
	e.app.Hub.PresenceDebounce = 50 * time.Millisecond
	agent := e.login("agent@lqz.test", "Agent")
	cust := e.login("ann@example.com", "Ann")
	agentWS := agent.listen()

	onlineIDs := func() []string {
		var out struct{ CustomerIDs []string }
		if st := agent.call("GET", "/api/agent/customers/online", nil, &out); st != 200 {
			t.Fatalf("online: %d", st)
		}
		return out.CustomerIDs
	}
	if got := onlineIDs(); len(got) != 0 {
		t.Fatalf("nobody connected: %v", got)
	}
	custWS := cust.mustDial()
	if ev := readType(t, agentWS, "customer.presence"); ev.CustomerID != cust.user.ID || !*ev.Online {
		t.Fatalf("online event: %+v", ev)
	}
	if got := onlineIDs(); len(got) != 1 || got[0] != cust.user.ID {
		t.Fatalf("online list: %v", got)
	}
	custWS.Close(websocket.StatusNormalClosure, "")
	if ev := readType(t, agentWS, "customer.presence"); ev.CustomerID != cust.user.ID || *ev.Online {
		t.Fatalf("offline event: %+v", ev)
	}
	if st, code := cust.errCode("GET", "/api/agent/customers/online", nil); st != 403 || code != "forbidden" {
		t.Fatalf("customer: %d %s", st, code)
	}
}

func TestCustomersSeeSupportNameNotAgents(t *testing.T) {
	e := newEnv(t, func(c *config.Config) { c.SupportName = "Lucy Queen Zone" })
	agent := e.login("agent@lqz.test", "Secret Agent Name")
	cust := e.login("ann@example.com", "Ann")
	conv := cust.conversation()
	custWS := cust.listen()
	agentWS := agent.listen()

	agent.send(agentMsgs(conv.ID), "hello")
	ev := readType(t, custWS, "message.created")
	if ev.Message.Sender.Name != "Lucy Queen Zone" || ev.Message.Sender.AvatarURL != nil {
		t.Fatalf("customer event sender: %+v", ev.Message.Sender)
	}
	if ev := readType(t, agentWS, "message.created"); ev.Message.Sender.Name != "Secret Agent Name" {
		t.Fatalf("agents must see the real name: %+v", ev.Message.Sender)
	}
	if up := readType(t, custWS, "conversation.updated"); up.Conversation.LastMessage.Sender.Name != "Lucy Queen Zone" ||
		up.Conversation.AssignedAgent.Name != "Lucy Queen Zone" {
		t.Fatalf("customer conversation.updated: %+v", up.Conversation)
	}
	p := cust.page(customerMsgs)
	if p.Messages[0].Sender.Name != "Lucy Queen Zone" {
		t.Fatalf("customer page: %+v", p.Messages[0].Sender)
	}
	c := cust.conversation()
	if c.LastMessage.Sender.Name != "Lucy Queen Zone" || c.AssignedAgent.Name != "Lucy Queen Zone" {
		t.Fatalf("customer conversation: %+v", c)
	}
	if ap := agent.page(agentMsgs(conv.ID)); ap.Messages[0].Sender.Name != "Secret Agent Name" {
		t.Fatalf("agent page: %+v", ap.Messages[0].Sender)
	}
	typingFrame(t, agentWS, `{"type":"typing","conversationId":"`+conv.ID+`","isTyping":true}`)
	if ty := readType(t, custWS, "typing"); ty.User.Name != "Lucy Queen Zone" {
		t.Fatalf("customer typing: %+v", ty.User)
	}
	_, raw := cust.request("GET", "/api/chat/conversation", nil, nil)
	_, rawMsgs := cust.request("GET", customerMsgs, nil, nil)
	if bytes.Contains(raw, []byte("Secret Agent")) || bytes.Contains(rawMsgs, []byte("Secret Agent")) {
		t.Fatal("agent name leaked to the customer")
	}
	var cfg struct{ SupportName string }
	e.anon().call("GET", "/api/auth/config", nil, &cfg)
	if cfg.SupportName != "Lucy Queen Zone" {
		t.Fatalf("auth config supportName: %q", cfg.SupportName)
	}
}

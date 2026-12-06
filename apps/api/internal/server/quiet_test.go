package server

import (
	"net/http"
	"slices"
	"strconv"
	"testing"

	"lqz/api/internal/chat"
)

// Tests for GET /api/agent/customers/quiet (docs/api/agent-v1.md, quiet players).

type quietPage struct {
	Customers  []chat.QuietCustomer
	Total      int
	NextCursor *string
}

func TestQuietCustomers(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	const own = "/api/chat/conversation/messages"

	// Last own message: alice 10 days ago, bob 40, carol today, dave 100. Erin never wrote.
	ages := map[string]int{"alice": 10, "bob": 40, "carol": 0, "dave": 100}
	ids := map[string]string{}
	for _, name := range []string{"alice", "bob", "carol", "dave", "erin"} {
		c := e.login(name+"@example.com", name)
		ids[name] = c.user.ID
		if name == "erin" {
			c.conversation() // has a conversation, but no message
			continue
		}
		if st, _ := c.send(own, "hi"); st != http.StatusCreated {
			t.Fatalf("%s send: %d", name, st)
		}
		if _, err := e.app.Pool.Exec(t.Context(),
			`UPDATE messages SET created_at = now() - make_interval(days => $2) WHERE sender_id = $1`,
			c.user.ID, ages[name]); err != nil {
			t.Fatal(err)
		}
	}
	// A recent agent reply to bob doesn't make bob active: only the customer's messages count.
	bobConv := ""
	for _, c := range listAll(t, agent) {
		if c.Customer.ID == ids["bob"] {
			bobConv = c.ID
		}
	}
	if st, _ := agent.send("/api/agent/conversations/"+bobConv+"/messages", "still there?"); st != http.StatusCreated {
		t.Fatalf("agent send: %d", st)
	}

	names := func(p quietPage) []string {
		var out []string
		for _, c := range p.Customers {
			out = append(out, c.Name)
		}
		return out
	}
	for days, want := range map[int][]string{
		7:  {"alice", "bob", "dave"},
		30: {"bob", "dave"},
		90: {"dave"},
	} {
		var p quietPage
		if st := agent.call("GET", "/api/agent/customers/quiet?days="+strconv.Itoa(days), nil, &p); st != 200 {
			t.Fatalf("days=%d: %d", days, st)
		}
		if got := names(p); !slices.Equal(got, want) || p.Total != len(want) || p.NextCursor != nil {
			t.Errorf("days=%d: %v total %d next %v, want %v", days, got, p.Total, p.NextCursor, want)
		}
	}

	// Paging: two per page, total stays the full count.
	var p1, p2 quietPage
	agent.call("GET", "/api/agent/customers/quiet?days=7&limit=2", nil, &p1)
	if p1.NextCursor == nil || p1.Total != 3 || !slices.Equal(names(p1), []string{"alice", "bob"}) {
		t.Fatalf("page 1: %v %d %v", names(p1), p1.Total, p1.NextCursor)
	}
	if p1.Customers[0].ConversationID == "" || p1.Customers[0].Email != "alice@example.com" {
		t.Errorf("row fields: %+v", p1.Customers[0])
	}
	agent.call("GET", "/api/agent/customers/quiet?days=7&limit=2&cursor="+*p1.NextCursor, nil, &p2)
	if p2.NextCursor != nil || !slices.Equal(names(p2), []string{"dave"}) {
		t.Errorf("page 2: %v %v", names(p2), p2.NextCursor)
	}

	// Validation and access.
	for _, q := range []string{"", "?days=5", "?days=abc", "?days=7&limit=0", "?days=7&limit=101", "?days=7&cursor=nope"} {
		if st, code := agent.errCode("GET", "/api/agent/customers/quiet"+q, nil); st != 422 {
			t.Errorf("%q: %d %s", q, st, code)
		}
	}
	alice := e.login("alice@example.com", "alice")
	if st := alice.call("GET", "/api/agent/customers/quiet?days=7", nil, nil); st != http.StatusForbidden {
		t.Errorf("customer: %d", st)
	}
	if st := e.anon().call("GET", "/api/agent/customers/quiet?days=7", nil, nil); st != http.StatusUnauthorized {
		t.Errorf("anonymous: %d", st)
	}
}

func listAll(t *testing.T, agent *client) []chat.Conversation {
	t.Helper()
	var out struct{ Conversations []chat.Conversation }
	if st := agent.call("GET", "/api/agent/conversations?limit=100", nil, &out); st != 200 {
		t.Fatalf("list: %d", st)
	}
	return out.Conversations
}

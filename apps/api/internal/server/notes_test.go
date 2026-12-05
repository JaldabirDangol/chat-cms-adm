package server

import (
	"bytes"
	"strings"
	"testing"

	"lqz/api/internal/chat"
	"lqz/api/internal/config"
)

func TestNicknameAndNotes(t *testing.T) {
	e := newEnv(t)
	agent := e.login("agent@lqz.test", "Agent")
	cust := e.login("ann@example.com", "Ann")
	other := e.login("bob@example.com", "Bob")
	cust.send(customerMsgs, "hi")
	agentWS := agent.listen()
	notesPath := "/api/agent/customers/" + cust.user.ID + "/notes"

	setNotes := func(body any) (int, chat.Notes) {
		var out struct{ Notes chat.Notes }
		st := agent.call("POST", notesPath, body, &out)
		return st, out.Notes
	}

	// Agent sets nickname + team note.
	st, n := setNotes(map[string]any{"nickname": "  VIP Ann ", "agentNote": "Pays by card. Prefers evenings."})
	if st != 200 || *n.Nickname != "VIP Ann" || *n.AgentNote != "Pays by card. Prefers evenings." ||
		n.AgentNoteUpdatedBy == nil || n.AgentNoteUpdatedBy.ID != agent.user.ID || n.AgentNoteUpdatedAt == nil {
		t.Fatalf("set: %d %+v", st, n)
	}
	if ev := readType(t, agentWS, "customer.updated"); ev.CustomerID != cust.user.ID {
		t.Fatalf("customer.updated: %+v", ev)
	}
	if ev := readType(t, agentWS, "conversation.updated"); ev.Conversation.Customer.Nickname == nil ||
		*ev.Conversation.Customer.Nickname != "VIP Ann" {
		t.Fatalf("nickname in conversation.updated: %+v", ev.Conversation)
	}
	// Partial update: only the note changes; nickname kept.
	if _, n := setNotes(map[string]any{"agentNote": "Updated"}); *n.Nickname != "VIP Ann" || *n.AgentNote != "Updated" {
		t.Fatalf("partial: %+v", n)
	}
	// Agents see nickname in lists and search by it.
	if got := agent.inbox("?q=vip").Conversations; len(got) != 1 || *got[0].Customer.Nickname != "VIP Ann" {
		t.Fatalf("search by nickname: %+v", got)
	}

	// Customer writes their note; agents see it.
	var cn chat.CustomerNote
	if st := cust.call("POST", "/api/chat/note", map[string]any{"note": " Game ID 12345, server EU "}, &cn); st != 200 ||
		*cn.Note != "Game ID 12345, server EU" || cn.UpdatedAt == nil {
		t.Fatalf("customer note: %d %+v", st, cn)
	}
	readType(t, agentWS, "customer.updated")
	var prof struct{ Customer chat.CustomerProfile }
	agent.call("GET", "/api/agent/customers/"+cust.user.ID, nil, &prof)
	if prof.Customer.Notes.CustomerNote == nil || *prof.Customer.Notes.CustomerNote != "Game ID 12345, server EU" ||
		*prof.Customer.Notes.AgentNote != "Updated" {
		t.Fatalf("profile notes: %+v", prof.Customer.Notes)
	}

	// The customer never receives the nickname or the team note.
	for _, p := range []string{"/api/chat/note", "/api/chat/conversation", customerMsgs} {
		_, raw := cust.request("GET", p, nil, nil)
		if bytes.Contains(raw, []byte("VIP Ann")) || bytes.Contains(raw, []byte("Updated")) {
			t.Fatalf("%s leaks agent-only data: %s", p, raw)
		}
	}
	if c := cust.conversation(); c.Customer.Nickname != nil {
		t.Fatal("customer sees nickname")
	}
	// Another customer sees only their own (empty) note.
	var on chat.CustomerNote
	other.call("GET", "/api/chat/note", nil, &on)
	if on.Note != nil {
		t.Fatalf("other customer's note: %+v", on)
	}
	// Customers cannot use the agent endpoint; agents cannot use the customer one.
	if st, _ := cust.errCode("POST", notesPath, map[string]any{"agentNote": "x"}); st != 403 {
		t.Fatalf("customer on agent notes: %d", st)
	}
	if st, _ := agent.errCode("POST", "/api/chat/note", map[string]any{"note": "x"}); st != 403 {
		t.Fatalf("agent on customer note: %d", st)
	}

	// Clearing.
	if _, n := setNotes(map[string]any{"nickname": nil, "agentNote": "   "}); n.Nickname != nil || n.AgentNote != nil {
		t.Fatalf("clear: %+v", n)
	}
	cust.call("POST", "/api/chat/note", map[string]any{"note": ""}, &cn)
	if cn.Note != nil {
		t.Fatalf("clear customer note: %+v", cn)
	}

	// Validation and lookup.
	for name, body := range map[string]any{
		"long nickname": map[string]any{"nickname": strings.Repeat("x", chat.MaxNicknameRunes+1)},
		"multiline":     map[string]any{"nickname": "a\nb"},
		"long note":     map[string]any{"agentNote": strings.Repeat("x", chat.MaxNoteRunes+1)},
	} {
		if st, code := agent.errCode("POST", notesPath, body); st != 422 || code != "validation" {
			t.Errorf("%s: %d %s", name, st, code)
		}
	}
	if st, _ := cust.errCode("POST", "/api/chat/note", map[string]any{"note": strings.Repeat("x", chat.MaxNoteRunes+1)}); st != 422 {
		t.Errorf("long customer note: %d", st)
	}
	for _, id := range []string{"nope", agent.user.ID, "00000000-0000-4000-8000-000000000000"} {
		if st, _ := agent.errCode("POST", "/api/agent/customers/"+id+"/notes", map[string]any{"nickname": "x"}); st != 404 {
			t.Errorf("notes for %s: %d", id, st)
		}
	}
}

func TestScamAlert(t *testing.T) {
	e := newEnv(t, func(c *config.Config) { c.AgentEmails = append(c.AgentEmails, "agent2@lqz.test") })
	agent := e.login("agent@lqz.test", "Agent")
	agent2 := e.login("agent2@lqz.test", "Agent Two")
	cust := e.login("sam@example.com", "Sam")
	cust.send(customerMsgs, "hi")
	agentWS := agent.listen()
	path := "/api/agent/customers/" + cust.user.ID + "/scam"
	flag := func(a *client, body any) chat.Notes {
		t.Helper()
		var out struct{ Notes chat.Notes }
		if st := a.call("POST", path, body, &out); st != 200 {
			t.Fatalf("scam %v: %d", body, st)
		}
		return out.Notes
	}

	n := flag(agent, map[string]any{"flagged": true, "reason": " Chargeback after top-up "})
	if n.ScamAlert == nil || *n.ScamAlert.Reason != "Chargeback after top-up" ||
		n.ScamAlert.FlaggedBy == nil || n.ScamAlert.FlaggedBy.ID != agent.user.ID {
		t.Fatalf("flag: %+v", n.ScamAlert)
	}
	readType(t, agentWS, "customer.updated")
	if ev := readType(t, agentWS, "conversation.updated"); !ev.Conversation.Customer.ScamAlert {
		t.Fatal("conversation.updated without scamAlert")
	}
	if got := agent.inbox("").Conversations; len(got) != 1 || !got[0].Customer.ScamAlert {
		t.Fatalf("list: %+v", got)
	}
	// Another agent edits the reason: original flagger and time kept.
	first := n.ScamAlert.FlaggedAt
	n = flag(agent2, map[string]any{"flagged": true, "reason": "Fake payment screenshot"})
	if *n.ScamAlert.Reason != "Fake payment screenshot" || n.ScamAlert.FlaggedBy.ID != agent.user.ID ||
		!n.ScamAlert.FlaggedAt.Equal(first) {
		t.Fatalf("edit reason: %+v", n.ScamAlert)
	}

	// The customer never sees it.
	for _, p := range []string{"/api/chat/conversation", "/api/chat/note", customerMsgs} {
		_, raw := cust.request("GET", p, nil, nil)
		if bytes.Contains(raw, []byte("Fake payment")) || bytes.Contains(raw, []byte(`"scamAlert":true`)) {
			t.Fatalf("%s leaks scam alert: %s", p, raw)
		}
	}
	if st, _ := cust.errCode("POST", path, map[string]any{"flagged": true}); st != 403 {
		t.Fatalf("customer flagging: %d", st)
	}

	// Validation.
	if st, _ := agent.errCode("POST", path, map[string]any{"reason": "x"}); st != 422 {
		t.Errorf("missing flagged: %d", st)
	}
	if st, _ := agent.errCode("POST", path, map[string]any{"flagged": true, "reason": strings.Repeat("x", chat.MaxScamReason+1)}); st != 422 {
		t.Errorf("long reason: %d", st)
	}
	if st, _ := agent.errCode("POST", "/api/agent/customers/"+agent.user.ID+"/scam", map[string]any{"flagged": true}); st != 404 {
		t.Errorf("flag agent: %d", st)
	}

	// Unflag clears everything; flag without reason works.
	if n := flag(agent, map[string]any{"flagged": false}); n.ScamAlert != nil {
		t.Fatalf("unflag: %+v", n.ScamAlert)
	}
	if got := agent.inbox("").Conversations; got[0].Customer.ScamAlert {
		t.Fatal("still flagged in list")
	}
	if n := flag(agent2, map[string]any{"flagged": true}); n.ScamAlert == nil || n.ScamAlert.Reason != nil ||
		n.ScamAlert.FlaggedBy.ID != agent2.user.ID {
		t.Fatalf("reflag: %+v", n.ScamAlert)
	}
}

package realtime

import (
	"testing"
	"time"

	"github.com/coder/websocket"

	"lqz/api/internal/chat"
	"lqz/api/internal/testutil"
)

func closed(c *client) bool {
	select {
	case <-c.done:
		return true
	default:
		return false
	}
}

func TestDeliveryScope(t *testing.T) {
	h := NewHub(testutil.Logger())
	alice := newClient("alice", "s1", false, 4)
	bob := newClient("bob", "s2", false, 4)
	agent := newClient("agent", "s3", true, 4)
	for _, c := range []*client{alice, bob, agent} {
		h.register(c)
	}
	for _, c := range []*client{alice, bob, agent} { // drop presence events from registering
		for len(c.send) > 0 {
			<-c.send
		}
	}
	h.MessageCreated("alice", chat.Message{ID: "m1"})
	if len(alice.send) != 1 || len(agent.send) != 1 || len(bob.send) != 0 {
		t.Fatalf("alice=%d agent=%d bob=%d", len(alice.send), len(agent.send), len(bob.send))
	}
}

// A client that cannot keep up is disconnected with 1013 instead of silently losing events.
func TestSlowConsumerIsClosed(t *testing.T) {
	h := NewHub(testutil.Logger())
	slow := newClient("alice", "s1", false, 2) // nothing drains this queue
	h.register(slow)
	for i := 0; i < 2; i++ {
		h.MessageCreated("alice", chat.Message{ID: "m"})
	}
	if closed(slow) {
		t.Fatal("closed before the queue was full")
	}
	h.MessageCreated("alice", chat.Message{ID: "overflow"})
	if !closed(slow) || slow.closeCode != websocket.StatusTryAgainLater {
		t.Fatalf("slow consumer not closed with 1013 (closed=%v code=%d)", closed(slow), slow.closeCode)
	}
}

func TestCloseSessionAndShutdown(t *testing.T) {
	h := NewHub(testutil.Logger())
	a := newClient("u", "s1", false, 1)
	b := newClient("u", "s2", false, 1)
	h.register(a)
	h.register(b)
	h.CloseSession("s1")
	if !closed(a) || a.closeCode != websocket.StatusPolicyViolation || closed(b) {
		t.Fatal("CloseSession closed the wrong clients")
	}
	h.Close()
	if !closed(b) || b.closeCode != websocket.StatusGoingAway {
		t.Fatal("Close did not send 1001")
	}
	if h.register(newClient("u", "s3", false, 1)) {
		t.Fatal("registered after Close")
	}
	h.unregister(a)
	h.unregister(b)
	if !h.Wait(time.Second) {
		t.Fatal("Wait did not return after all clients left")
	}
}

func frames(c *client) []string {
	var out []string
	for len(c.send) > 0 {
		out = append(out, string(<-c.send))
	}
	return out
}

// Going offline is debounced; a stale timer from an earlier disconnect must not fire early.
func TestPresenceDebounce(t *testing.T) {
	h := NewHub(testutil.Logger())
	h.PresenceDebounce = 150 * time.Millisecond
	cust := newClient("cust", "s0", false, 16)
	h.register(cust)
	a1 := newClient("agent", "s1", true, 16)
	h.register(a1)
	if got := frames(cust); len(got) != 1 || got[0] != `{"type":"presence","agentsOnline":true}` {
		t.Fatalf("online: %v", got)
	}
	h.unregister(a1) // timer 1
	time.Sleep(100 * time.Millisecond)
	a2 := newClient("agent", "s2", true, 16)
	h.register(a2) // cancels timer 1
	h.unregister(a2)
	// timer 2 fires 150 ms after this point; timer 1 would have fired 50 ms from now.
	time.Sleep(100 * time.Millisecond)
	if got := frames(cust); len(got) != 0 {
		t.Fatalf("stale timer fired: %v", got)
	}
	time.Sleep(150 * time.Millisecond)
	if got := frames(cust); len(got) != 1 || got[0] != `{"type":"presence","agentsOnline":false}` {
		t.Fatalf("offline: %v", got)
	}
	if h.AgentsOnline() || h.AgentOnline("agent") {
		t.Fatal("agent still online")
	}
}

func TestConversationUpdatedPerSide(t *testing.T) {
	h := NewHub(testutil.Logger())
	alice := newClient("alice", "s1", false, 4)
	bob := newClient("bob", "s2", false, 4)
	agent := newClient("agent", "s3", true, 4)
	for _, c := range []*client{alice, bob, agent} {
		h.register(c)
	}
	for _, c := range []*client{alice, bob, agent} { // drop presence events from registering
		frames(c)
	}
	h.ConversationUpdated(chat.Conversation{ID: "c1", Customer: chat.Customer{ID: "alice"}})
	if len(alice.send) != 1 || len(agent.send) != 1 || len(bob.send) != 0 {
		t.Fatalf("alice=%d agent=%d bob=%d", len(alice.send), len(agent.send), len(bob.send))
	}
}

func TestCustomerPresence(t *testing.T) {
	h := NewHub(testutil.Logger())
	h.PresenceDebounce = 150 * time.Millisecond
	agent := newClient("agent", "s0", true, 16)
	h.register(agent)
	other := newClient("cust-b", "sb", false, 16)
	h.register(other)
	frames(agent) // cust-b online
	frames(other)

	c1 := newClient("cust", "s1", false, 16)
	h.register(c1)
	c2 := newClient("cust", "s2", false, 16) // second tab: no second event
	h.register(c2)
	if got := frames(agent); len(got) != 1 || got[0] != `{"type":"customer.presence","customerId":"cust","online":true}` {
		t.Fatalf("online: %v", got)
	}
	if got := frames(other); len(got) != 0 {
		t.Fatalf("customers must not see other customers: %v", got)
	}
	if got := h.OnlineCustomers(); len(got) != 2 || got[0] != "cust" || got[1] != "cust-b" {
		t.Fatalf("online list: %v", got)
	}
	h.unregister(c1)
	h.unregister(c2)
	// A reload inside the debounce window: no offline/online flicker.
	time.Sleep(50 * time.Millisecond)
	c3 := newClient("cust", "s3", false, 16)
	h.register(c3)
	time.Sleep(200 * time.Millisecond)
	if got := frames(agent); len(got) != 0 {
		t.Fatalf("reload flickered: %v", got)
	}
	h.unregister(c3)
	time.Sleep(250 * time.Millisecond)
	if got := frames(agent); len(got) != 1 || got[0] != `{"type":"customer.presence","customerId":"cust","online":false}` {
		t.Fatalf("offline: %v", got)
	}
	if got := h.OnlineCustomers(); len(got) != 1 || got[0] != "cust-b" {
		t.Fatalf("online list after: %v", got)
	}
}

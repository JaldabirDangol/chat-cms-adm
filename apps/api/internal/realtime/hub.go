// Package realtime delivers chat events over WebSockets from an in-memory hub.
//
// The hub lives in one process: the API is single-instance by design. To run several
// instances, fan events out through PostgreSQL LISTEN/NOTIFY (publish after commit, each
// instance's hub delivers to its own sockets).
package realtime

import (
	"context"
	"encoding/json"
	"log/slog"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"

	"lqz/api/internal/chat"
	"lqz/api/internal/httpx"
)

// Defaults for connection management (contract: "Reliability & real-time requirements").
const (
	DefaultQueueSize    = 256
	DefaultWriteTimeout = 10 * time.Second
	DefaultPingInterval = 25 * time.Second
	DefaultIdleTimeout  = 60 * time.Second

	// DefaultPresenceDebounce delays telling customers that no agent is online, so an agent
	// reloading the dashboard does not flicker the status (docs/api/agent-v1.md).
	DefaultPresenceDebounce = 5 * time.Second
	// TypingPerSecond caps client typing frames per connection; excess frames are dropped.
	TypingPerSecond = 2
)

// Directory resolves conversations for client → server frames (implemented by chat.Service).
type Directory interface {
	// ConversationOwner returns the customer of a conversation; an error if it does not exist.
	ConversationOwner(ctx context.Context, conversationID string) (customerID string, err error)
	// CustomerConversationID returns a customer's conversation; an error if there is none yet.
	CustomerConversationID(ctx context.Context, customerID string) (string, error)
}

// Hub tracks connected clients, fans out committed events, relays typing indicators and
// tracks agent presence. Typing and presence are ephemeral: never stored or replayed.
type Hub struct {
	QueueSize        int
	WriteTimeout     time.Duration
	PingInterval     time.Duration
	IdleTimeout      time.Duration
	PresenceDebounce time.Duration
	Directory        Directory // typing frames are ignored while nil
	// SupportName replaces agents' names in frames sent to customers.
	SupportName string

	log     *slog.Logger
	mu      sync.Mutex
	clients map[*client]struct{}
	closed  bool
	wg      sync.WaitGroup

	// Presence (guarded by mu): live sockets per agent, the agentsOnline value customers were
	// last told, and the pending debounced "offline" notification.
	agentConns map[string]int
	// Customers: live sockets, who agents were told is online, pending offline notices.
	customerConns  map[string]int
	customerShown  map[string]bool
	customerTimers map[string]*time.Timer
	customersSee   bool
	offlineTimer   *time.Timer
	offlineSeqNum  uint64
}

// NewHub creates a hub with default settings.
func NewHub(log *slog.Logger) *Hub {
	return &Hub{
		QueueSize: DefaultQueueSize, WriteTimeout: DefaultWriteTimeout,
		PingInterval: DefaultPingInterval, IdleTimeout: DefaultIdleTimeout,
		PresenceDebounce: DefaultPresenceDebounce,
		log:              log, clients: map[*client]struct{}{}, agentConns: map[string]int{},
		customerConns: map[string]int{}, customerShown: map[string]bool{}, customerTimers: map[string]*time.Timer{},
	}
}

// client is one WebSocket connection.
type client struct {
	userID    string
	sessionID string
	name      string
	agent     bool
	send      chan []byte

	// Typing state, used only by the connection's reader goroutine.
	typingWindow time.Time         // start of the current one-second window
	typingCount  int               // frames accepted in that window
	ownConvID    string            // customers: their conversation, once known
	owners       map[string]string // agents: conversation → customer cache (immutable facts)

	closeOnce   sync.Once
	done        chan struct{}
	closeCode   websocket.StatusCode
	closeReason string
	abrupt      bool // peer is unresponsive: drop the TCP connection without a close handshake
}

func newClient(userID, sessionID string, agent bool, queue int) *client {
	return &client{userID: userID, sessionID: sessionID, agent: agent,
		send: make(chan []byte, queue), done: make(chan struct{})}
}

// kick asks the connection to close with code. The first reason wins.
func (c *client) kick(code websocket.StatusCode, reason string) { c.kickWith(code, reason, false) }

func (c *client) kickWith(code websocket.StatusCode, reason string, abrupt bool) {
	c.closeOnce.Do(func() {
		c.closeCode, c.closeReason, c.abrupt = code, reason, abrupt
		close(c.done)
	})
}

// enqueue queues a frame. If the queue is full the client cannot keep up: it is
// disconnected (it will reconnect and catch up with ?after=) rather than silently missing
// an event.
func (c *client) enqueue(b []byte) bool {
	select {
	case <-c.done:
		return false
	default:
	}
	select {
	case c.send <- b:
		return true
	default:
		c.kick(websocket.StatusTryAgainLater, "send queue full; reconnect and catch up")
		return false
	}
}

func (c *client) role() string {
	if c.agent {
		return "agent"
	}
	return "customer"
}

// register adds a client; it fails after Close. An agent's first socket announces them online.
func (h *Hub) register(c *client) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed {
		return false
	}
	h.clients[c] = struct{}{}
	h.wg.Add(1)
	if c.agent {
		h.agentConns[c.userID]++
		if h.agentConns[c.userID] == 1 {
			h.agentPresenceLocked(c.userID, true)
		}
	} else {
		h.customerConns[c.userID]++
		if t := h.customerTimers[c.userID]; t != nil {
			t.Stop()
			delete(h.customerTimers, c.userID)
		}
		if !h.customerShown[c.userID] {
			h.customerShown[c.userID] = true
			h.customerPresenceLocked(c.userID, true)
		}
	}
	return true
}

// unregister removes a client. An agent's last socket announces them offline.
func (h *Hub) unregister(c *client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := h.clients[c]; !ok {
		return
	}
	delete(h.clients, c)
	h.wg.Done()
	if c.agent {
		h.agentConns[c.userID]--
		if h.agentConns[c.userID] <= 0 {
			delete(h.agentConns, c.userID)
			h.agentPresenceLocked(c.userID, false)
		}
	} else {
		h.customerConns[c.userID]--
		if h.customerConns[c.userID] <= 0 {
			delete(h.customerConns, c.userID)
			if h.customerShown[c.userID] && h.customerTimers[c.userID] == nil && !h.closed {
				id := c.userID
				h.customerTimers[id] = time.AfterFunc(h.PresenceDebounce, func() { h.customerOfflineElapsed(id) })
			}
		}
	}
}

// customerOfflineElapsed tells agents a customer went offline, unless they reconnected.
func (h *Hub) customerOfflineElapsed(id string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.customerTimers, id)
	if h.closed || h.customerConns[id] > 0 || !h.customerShown[id] {
		return
	}
	delete(h.customerShown, id)
	h.customerPresenceLocked(id, false)
}

// customerPresenceLocked tells agents a customer came online or went offline. Caller holds h.mu.
func (h *Hub) customerPresenceLocked(customerID string, online bool) {
	b := h.marshal(customerPresenceEvent{Type: "customer.presence", CustomerID: customerID, Online: online})
	if b == nil {
		return
	}
	for c := range h.clients {
		if c.agent {
			c.enqueue(b)
		}
	}
}

// OnlineCustomers returns the customers agents currently see as online, sorted.
func (h *Hub) OnlineCustomers() []string {
	h.mu.Lock()
	defer h.mu.Unlock()
	out := make([]string, 0, len(h.customerShown))
	for id := range h.customerShown {
		out = append(out, id)
	}
	slices.Sort(out)
	return out
}

// Event is a server → client frame for message.created.
type Event struct {
	Type    string        `json:"type"`
	Message *chat.Message `json:"message,omitempty"`
}

type conversationEvent struct {
	Type         string            `json:"type"`
	Conversation chat.Conversation `json:"conversation"`
}

type presenceEvent struct {
	Type         string `json:"type"`
	AgentsOnline bool   `json:"agentsOnline"`
}

type customerPresenceEvent struct {
	Type       string `json:"type"`
	CustomerID string `json:"customerId"`
	Online     bool   `json:"online"`
}

type agentPresenceEvent struct {
	Type    string `json:"type"`
	AgentID string `json:"agentId"`
	Online  bool   `json:"online"`
}

type typingUser struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Role string `json:"role"`
}

type typingEvent struct {
	Type           string     `json:"type"`
	ConversationID string     `json:"conversationId"`
	User           typingUser `json:"user"`
	IsTyping       bool       `json:"isTyping"`
}

func (h *Hub) marshal(v any) []byte {
	b, err := json.Marshal(v)
	if err != nil {
		h.log.Error("marshal event", "err", err)
	}
	return b
}

// ConversationUpdated implements chat.Publisher: agents get the agent-side unread count,
// the conversation's customer gets theirs.
func (h *Hub) ConversationUpdated(conv chat.Conversation) {
	forAgents := h.marshal(conversationEvent{Type: "conversation.updated", Conversation: conv.ForAgent()})
	forCustomer := h.marshal(conversationEvent{Type: "conversation.updated", Conversation: conv.ForCustomer(h.SupportName)})
	if forAgents == nil || forCustomer == nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.clients {
		switch {
		case c.agent:
			c.enqueue(forAgents)
		case c.userID == conv.Customer.ID:
			c.enqueue(forCustomer)
		}
	}
}

// agentPresenceLocked tells agents that agentID came online or went offline, and updates
// what customers see. Caller holds h.mu.
func (h *Hub) agentPresenceLocked(agentID string, online bool) {
	if b := h.marshal(agentPresenceEvent{Type: "agent.presence", AgentID: agentID, Online: online}); b != nil {
		for c := range h.clients {
			if c.agent {
				c.enqueue(b)
			}
		}
	}
	if len(h.agentConns) > 0 {
		h.offlineSeqNum++ // invalidates a pending offline notification
		if h.offlineTimer != nil {
			h.offlineTimer.Stop()
			h.offlineTimer = nil
		}
		if !h.customersSee {
			h.setCustomersSeeLocked(true)
		}
		return
	}
	if h.customersSee && h.offlineTimer == nil && !h.closed {
		h.offlineSeqNum++
		seq := h.offlineSeqNum
		h.offlineTimer = time.AfterFunc(h.PresenceDebounce, func() { h.offlineElapsed(seq) })
	}
}

// offlineElapsed tells customers no agent is online, unless one came back meanwhile.
func (h *Hub) offlineElapsed(seq uint64) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if seq != h.offlineSeqNum || h.closed {
		return
	}
	h.offlineTimer = nil
	if len(h.agentConns) == 0 && h.customersSee {
		h.setCustomersSeeLocked(false)
	}
}

func (h *Hub) setCustomersSeeLocked(online bool) {
	h.customersSee = online
	b := h.marshal(presenceEvent{Type: "presence", AgentsOnline: online})
	if b == nil {
		return
	}
	for c := range h.clients {
		if !c.agent {
			c.enqueue(b)
		}
	}
}

// AgentsOnline reports whether at least one agent has a live socket.
func (h *Hub) AgentsOnline() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.agentConns) > 0
}

// AgentOnline reports whether agentID has a live socket.
func (h *Hub) AgentOnline(agentID string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.agentConns[agentID] > 0
}

// typingFrame is the client → server typing frame.
type typingFrame struct {
	ConversationID string `json:"conversationId"`
	IsTyping       *bool  `json:"isTyping"`
}

const maxOwnerCache = 256

// typing relays a client's typing indicator. Frames over the rate limit, malformed frames
// and conversations the client may not access are dropped silently. Customers always type
// in their own conversation (a conversationId they send is ignored); agents must name one.
// Recipients: every agent and the conversation's customer, except the sender's own sockets.
func (h *Hub) typing(ctx context.Context, from *client, data []byte) {
	now := time.Now()
	if now.Sub(from.typingWindow) >= time.Second {
		from.typingWindow, from.typingCount = now, 0
	}
	if from.typingCount >= TypingPerSecond {
		return
	}
	from.typingCount++

	var in typingFrame
	if json.Unmarshal(data, &in) != nil || in.IsTyping == nil || h.Directory == nil {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var convID, customerID string
	if from.agent {
		if !httpx.IsUUID(in.ConversationID) {
			return
		}
		convID = strings.ToLower(in.ConversationID)
		if customerID = from.owners[convID]; customerID == "" {
			owner, err := h.Directory.ConversationOwner(ctx, convID)
			if err != nil {
				return
			}
			if from.owners == nil || len(from.owners) >= maxOwnerCache {
				from.owners = map[string]string{}
			}
			from.owners[convID], customerID = owner, owner
		}
	} else {
		if from.ownConvID == "" {
			id, err := h.Directory.CustomerConversationID(ctx, from.userID)
			if err != nil {
				return
			}
			from.ownConvID = id
		}
		convID, customerID = from.ownConvID, from.userID
	}
	b := h.marshal(typingEvent{Type: "typing", ConversationID: convID, IsTyping: *in.IsTyping,
		User: typingUser{ID: from.userID, Name: from.name, Role: from.role()}})
	forCustomer := b
	if from.agent { // the customer sees the business, not the agent
		name := h.SupportName
		if name == "" {
			name = chat.DefaultSupportName
		}
		forCustomer = h.marshal(typingEvent{Type: "typing", ConversationID: convID, IsTyping: *in.IsTyping,
			User: typingUser{ID: from.userID, Name: name, Role: from.role()}})
	}
	if b == nil || forCustomer == nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.clients {
		if c.userID == from.userID {
			continue
		}
		switch {
		case c.agent:
			c.enqueue(b)
		case c.userID == customerID:
			c.enqueue(forCustomer)
		}
	}
}

// MessageCreated implements chat.Publisher: agents get every message, customers only those
// in their own conversation.
func (h *Hub) MessageCreated(customerID string, m chat.Message) {
	forAgents := h.marshal(Event{Type: "message.created", Message: &m})
	cm := m.ForCustomer(h.SupportName)
	forCustomer := h.marshal(Event{Type: "message.created", Message: &cm})
	if forAgents == nil || forCustomer == nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.clients {
		switch {
		case c.agent:
			c.enqueue(forAgents)
		case c.userID == customerID:
			c.enqueue(forCustomer)
		}
	}
}

type customerUpdatedEvent struct {
	Type       string `json:"type"`
	CustomerID string `json:"customerId"`
}

// CustomerUpdated implements chat.Publisher: agents refetch that customer's profile/notes.
func (h *Hub) CustomerUpdated(customerID string) {
	b := h.marshal(customerUpdatedEvent{Type: "customer.updated", CustomerID: customerID})
	if b == nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.clients {
		if c.agent {
			c.enqueue(b)
		}
	}
}

type conversationDeletedEvent struct {
	Type           string `json:"type"`
	ConversationID string `json:"conversationId"`
}

// ConversationDeleted tells agents a conversation is gone (its customer deleted their account,
// docs/api/profile-v1.md).
func (h *Hub) ConversationDeleted(conversationID string) {
	b := h.marshal(conversationDeletedEvent{Type: "conversation.deleted", ConversationID: conversationID})
	if b == nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.clients {
		if c.agent {
			c.enqueue(b)
		}
	}
}

// CloseSession disconnects every socket opened with sessionID (after logout/revocation).
func (h *Hub) CloseSession(sessionID string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.clients {
		if c.sessionID == sessionID {
			c.kick(websocket.StatusPolicyViolation, "session ended")
		}
	}
}

// Close disconnects all clients with 1001 (going away) and refuses new ones.
func (h *Hub) Close() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.closed = true
	for id, t := range h.customerTimers {
		t.Stop()
		delete(h.customerTimers, id)
	}
	if h.offlineTimer != nil {
		h.offlineTimer.Stop()
		h.offlineTimer = nil
	}
	for c := range h.clients {
		c.kick(websocket.StatusGoingAway, "server shutting down")
	}
}

// Wait blocks until every connection has finished or timeout elapses.
func (h *Hub) Wait(timeout time.Duration) bool {
	ch := make(chan struct{})
	go func() { h.wg.Wait(); close(ch) }()
	select {
	case <-ch:
		return true
	case <-time.After(timeout):
		return false
	}
}

// Count returns the number of connected clients.
func (h *Hub) Count() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.clients)
}

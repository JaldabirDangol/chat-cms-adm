// Package realtime delivers chat events over WebSockets from an in-memory hub.
//
// The hub lives in one process: the API is single-instance by design. To run several
// instances, fan events out through PostgreSQL LISTEN/NOTIFY (publish after commit, each
// instance's hub delivers to its own sockets).
package realtime

import (
	"encoding/json"
	"log/slog"
	"sync"
	"time"

	"github.com/coder/websocket"

	"lqz/api/internal/chat"
)

// Defaults for connection management (contract: "Reliability & real-time requirements").
const (
	DefaultQueueSize    = 256
	DefaultWriteTimeout = 10 * time.Second
	DefaultPingInterval = 25 * time.Second
	DefaultIdleTimeout  = 60 * time.Second
)

// Hub tracks connected clients and fans out committed events.
type Hub struct {
	QueueSize    int
	WriteTimeout time.Duration
	PingInterval time.Duration
	IdleTimeout  time.Duration

	log     *slog.Logger
	mu      sync.Mutex
	clients map[*client]struct{}
	closed  bool
	wg      sync.WaitGroup
}

// NewHub creates a hub with default settings.
func NewHub(log *slog.Logger) *Hub {
	return &Hub{
		QueueSize: DefaultQueueSize, WriteTimeout: DefaultWriteTimeout,
		PingInterval: DefaultPingInterval, IdleTimeout: DefaultIdleTimeout,
		log: log, clients: map[*client]struct{}{},
	}
}

// client is one WebSocket connection.
type client struct {
	userID    string
	sessionID string
	agent     bool
	send      chan []byte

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

// register adds a client; it fails after Close.
func (h *Hub) register(c *client) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed {
		return false
	}
	h.clients[c] = struct{}{}
	h.wg.Add(1)
	return true
}

func (h *Hub) unregister(c *client) {
	h.mu.Lock()
	if _, ok := h.clients[c]; ok {
		delete(h.clients, c)
		h.wg.Done()
	}
	h.mu.Unlock()
}

// Event is a server → client frame.
type Event struct {
	Type    string        `json:"type"`
	Message *chat.Message `json:"message,omitempty"`
}

// MessageCreated implements chat.Publisher: agents get every message, customers only those
// in their own conversation.
func (h *Hub) MessageCreated(customerID string, m chat.Message) {
	b, err := json.Marshal(Event{Type: "message.created", Message: &m})
	if err != nil {
		h.log.Error("marshal event", "err", err)
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.clients {
		if c.agent || c.userID == customerID {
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

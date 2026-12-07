// Package chat implements conversations and messages. Messages are committed before they are
// acknowledged or published to real-time subscribers.
package chat

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/auth"
	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
	"lqz/api/internal/storage"
	"lqz/api/internal/users"
)

// Limits from the contract.
const (
	MaxBodyRunes = 4000
	DefaultLimit = 50
	MaxLimit     = 100
	SendLimit    = 20
	SendWindow   = 10 * time.Second
)

// Sender is the author of a message.
type Sender struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	AvatarURL *string `json:"avatarUrl"`
	Role      string  `json:"role"`
}

// Message is the contract type Message.
type Message struct {
	ID             string  `json:"id"`
	ConversationID string  `json:"conversationId"`
	ClientID       *string `json:"clientId"`
	Sender         Sender  `json:"sender"`
	Body           string  `json:"body"`
	// Attachments in send order; never nil (an empty JSON array for text messages).
	Attachments []Attachment `json:"attachments"`
	CreatedAt   time.Time    `json:"createdAt"`
}

// Customer is the conversation owner as shown in Conversation.
type Customer struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Email     string  `json:"email"`
	AvatarURL *string `json:"avatarUrl"`
	// Nickname is set by agents and only ever sent to agents (docs/api/notes-v1.md).
	Nickname *string `json:"nickname"`
	// ScamAlert: agents flagged this customer as a scammer. Agents only.
	ScamAlert bool `json:"scamAlert"`
}

// AgentRef is the contract type AgentRef.
type AgentRef struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	AvatarURL *string `json:"avatarUrl"`
}

// Conversation is the contract type Conversation (docs/api/agent-v1.md). UnreadCount is for
// one viewer: services load both sides' counts and return ForAgent() or ForCustomer().
type Conversation struct {
	ID                        string     `json:"id"`
	Customer                  Customer   `json:"customer"`
	Status                    string     `json:"status"`
	AssignedAgent             *AgentRef  `json:"assignedAgent"`
	LastMessage               *Message   `json:"lastMessage"`
	LastMessageAt             *time.Time `json:"lastMessageAt"`
	CustomerLastReadMessageID *string    `json:"customerLastReadMessageId"`
	AgentLastReadMessageID    *string    `json:"agentLastReadMessageId"`
	UnreadCount               int        `json:"unreadCount"`
	ClosedAt                  *time.Time `json:"closedAt"`
	CreatedAt                 time.Time  `json:"createdAt"`

	customerUnread int // agent messages after the customer's read marker
	agentUnread    int // customer messages after the team's read marker
}

// ForAgent returns c with UnreadCount for the agent side (shared by the whole team).
func (c Conversation) ForAgent() Conversation {
	c.UnreadCount = c.agentUnread
	return c
}

// DefaultSupportName is used when no SUPPORT_NAME is configured.
const DefaultSupportName = "Lucy Queen Zone"

// ForCustomer returns c with UnreadCount for the customer and agents shown as supportName.
func (c Conversation) ForCustomer(supportName string) Conversation {
	c.UnreadCount = c.customerUnread
	c.Customer.Nickname = nil // agents only
	c.Customer.ScamAlert = false
	if c.AssignedAgent != nil {
		c.AssignedAgent = &AgentRef{ID: c.AssignedAgent.ID, Name: orSupport(supportName)}
	}
	if c.LastMessage != nil {
		m := c.LastMessage.ForCustomer(supportName)
		c.LastMessage = &m
	}
	return c
}

// ForCustomer returns m as a customer sees it: an agent sender is shown as the business
// (supportName, no photo). Customers' own messages are unchanged.
func (m Message) ForCustomer(supportName string) Message {
	if m.Sender.Role == users.RoleAgent {
		m.Sender.Name = orSupport(supportName)
		m.Sender.AvatarURL = nil
	}
	return m
}

func orSupport(name string) string {
	if name == "" {
		return DefaultSupportName
	}
	return name
}

// Ref identifies a conversation and its owner: enough to authorize and route.
type Ref struct {
	ID         string
	CustomerID string
}

// Publisher receives committed changes for real-time delivery. It is called only after the
// transaction that made the change has committed.
type Publisher interface {
	MessageCreated(customerID string, m Message)
	// CustomerUpdated tells agents a customer's nickname or notes changed.
	CustomerUpdated(customerID string)
	// ConversationUpdated carries both sides' unread counts; the publisher sends ForAgent()
	// to agents and ForCustomer(supportName) to the customer.
	ConversationUpdated(c Conversation)
}

// Service holds chat logic.
type Service struct {
	pool          *pgxpool.Pool
	pub           Publisher
	log           *slog.Logger
	limiter       *auth.Limiter
	store         storage.Store
	uploadLimiter *auth.Limiter

	// SupportName replaces agents' names in everything sent to customers.
	SupportName string
	// PushDelay > 0 queues a push to the other side's phones with every message, due after
	// this delay (docs/api/push-v1.md). 0: push is off.
	PushDelay time.Duration
}

// NewService creates a chat service. pub may be nil; store holds attachment bytes.
func NewService(pool *pgxpool.Pool, pub Publisher, store storage.Store, log *slog.Logger) *Service {
	return &Service{pool: pool, pub: pub, log: log, store: store,
		limiter:       auth.NewLimiter(SendLimit, SendWindow),
		uploadLimiter: auth.NewLimiter(UploadLimit, UploadWindow)}
}

// ErrRateLimited is returned when a user sends too many messages.
var ErrRateLimited = &httpx.Error{Status: http.StatusTooManyRequests, Code: httpx.CodeRateLimited,
	Message: "You are sending messages too quickly. Please wait a moment."}

func msgFromRow(r sqlc.GetMessageRow) Message {
	return Message{
		ID: r.ID, ConversationID: r.ConversationID, ClientID: r.ClientID, Body: r.Body, CreatedAt: r.CreatedAt.UTC(),
		Attachments: []Attachment{},
		Sender:      Sender{ID: r.SenderID, Name: r.SenderName, AvatarURL: r.SenderAvatarUrl, Role: r.SenderRole},
	}
}

// CustomerRef returns the customer's conversation, creating it on first use.
func (s *Service) CustomerRef(ctx context.Context, u users.User) (Ref, error) {
	if u.IsAgent() {
		return Ref{}, httpx.ErrForbidden
	}
	q := sqlc.New(s.pool)
	if err := q.EnsureConversation(ctx, u.ID); err != nil {
		return Ref{}, err
	}
	id, err := q.ConversationIDByCustomer(ctx, u.ID)
	if err != nil {
		return Ref{}, err
	}
	return Ref{ID: id, CustomerID: u.ID}, nil
}

// CustomerConversation returns the customer's conversation (customer's view), creating it on
// first use.
func (s *Service) CustomerConversation(ctx context.Context, u users.User) (Conversation, error) {
	ref, err := s.CustomerRef(ctx, u)
	if err != nil {
		return Conversation{}, err
	}
	c, err := s.load(ctx, ref.ID)
	if err != nil {
		return Conversation{}, err
	}
	return c.ForCustomer(s.SupportName), nil
}

// ConversationRef looks up a conversation by ID (agents). Unknown or malformed IDs → 404.
func (s *Service) ConversationRef(ctx context.Context, id string) (Ref, error) {
	if !httpx.IsUUID(id) {
		return Ref{}, httpx.ErrNotFound
	}
	row, err := sqlc.New(s.pool).GetConversationRef(ctx, strings.ToLower(id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Ref{}, httpx.ErrNotFound
	}
	if err != nil {
		return Ref{}, err
	}
	return Ref{ID: row.ID, CustomerID: row.CustomerID}, nil
}

// Page selects messages. Before and After are message IDs and are mutually exclusive.
type Page struct {
	Before string
	After  string
	Limit  int
}

// ListMessages returns one page of a conversation, oldest → newest, and whether more
// messages exist beyond it (older for Before / no cursor, newer for After).
func (s *Service) ListMessages(ctx context.Context, conversationID string, p Page) ([]Message, bool, error) {
	if p.Before != "" && p.After != "" {
		return nil, false, httpx.Validation("Use either before or after, not both.")
	}
	if p.Limit == 0 {
		p.Limit = DefaultLimit
	}
	if p.Limit < 1 || p.Limit > MaxLimit {
		return nil, false, httpx.Validation("limit must be between 1 and %d.", MaxLimit)
	}
	q := sqlc.New(s.pool)
	cursor := func(name, id string) (sqlc.GetMessageRow, error) {
		if !httpx.IsUUID(id) {
			return sqlc.GetMessageRow{}, httpx.Validation("%s must be a message id.", name)
		}
		m, err := q.GetMessage(ctx, strings.ToLower(id))
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && m.ConversationID != conversationID) {
			return m, httpx.Validation("%s does not refer to a message in this conversation.", name)
		}
		return m, err
	}
	n := int32(p.Limit + 1)
	var rows []sqlc.GetMessageRow
	switch {
	case p.After != "":
		c, err := cursor("after", p.After)
		if err != nil {
			return nil, false, err
		}
		rs, err := q.ListMessagesAfter(ctx, sqlc.ListMessagesAfterParams{
			ConversationID: conversationID, AfterCreatedAt: c.CreatedAt, AfterID: c.ID, RowLimit: n})
		if err != nil {
			return nil, false, err
		}
		for _, r := range rs {
			rows = append(rows, sqlc.GetMessageRow(r))
		}
	case p.Before != "":
		c, err := cursor("before", p.Before)
		if err != nil {
			return nil, false, err
		}
		rs, err := q.ListMessagesBefore(ctx, sqlc.ListMessagesBeforeParams{
			ConversationID: conversationID, BeforeCreatedAt: c.CreatedAt, BeforeID: c.ID, RowLimit: n})
		if err != nil {
			return nil, false, err
		}
		for _, r := range rs {
			rows = append(rows, sqlc.GetMessageRow(r))
		}
	default:
		rs, err := q.ListMessages(ctx, sqlc.ListMessagesParams{ConversationID: conversationID, Limit: n})
		if err != nil {
			return nil, false, err
		}
		for _, r := range rs {
			rows = append(rows, sqlc.GetMessageRow(r))
		}
	}
	hasMore := len(rows) > p.Limit
	if hasMore {
		rows = rows[:p.Limit]
	}
	out := make([]Message, 0, len(rows))
	ptrs := make([]*Message, 0, len(rows))
	for _, r := range rows {
		out = append(out, msgFromRow(r))
	}
	for i := range out {
		ptrs = append(ptrs, &out[i])
	}
	if err := s.withAttachments(ctx, q, ptrs); err != nil {
		return nil, false, err
	}
	if p.After == "" { // queried newest first
		slices.Reverse(out)
	}
	return out, hasMore, nil
}

// ValidateBody trims and checks a message body. An empty body is allowed only when the
// message carries attachments (allowEmpty).
func ValidateBody(body string, allowEmpty bool) (string, error) {
	body = strings.TrimSpace(body)
	if !utf8.ValidString(body) {
		return "", httpx.Validation("Message must be valid text.")
	}
	n := utf8.RuneCountInString(body)
	if n == 0 && !allowEmpty {
		return "", httpx.Validation("Message cannot be empty.")
	}
	if n > MaxBodyRunes {
		return "", httpx.Validation("Message must be at most %d characters.", MaxBodyRunes)
	}
	if strings.ContainsRune(body, 0) {
		return "", httpx.Validation("Message contains invalid characters.")
	}
	return body, nil
}

// What a customer's message was sent from.
const (
	FromWeb = "web"
	FromApp = "app"
)

// Send stores a message from sender in conv. It is idempotent per (sender, clientID): a
// retry returns the stored message with created=false and is not published again.
// The message is committed before it is returned or published.
//
// In the same transaction the sender's side has read up to its own message; an agent reply
// auto-assigns an unassigned conversation; a customer message reopens a closed one.
//
// from (FromWeb or FromApp) is stored with customers' messages only (docs/api/visitors-v1.md).
func (s *Service) Send(ctx context.Context, sender users.User, conv Ref, body, clientID string, attachmentIDs []string, from string) (Message, bool, error) {
	ids, err := validateAttachmentIDs(attachmentIDs)
	if err != nil {
		return Message{}, false, err
	}
	body, err = ValidateBody(body, len(ids) > 0)
	if err != nil {
		return Message{}, false, err
	}
	if !httpx.IsUUID(clientID) {
		return Message{}, false, httpx.Validation("clientId must be a UUID.")
	}
	clientID = strings.ToLower(clientID)
	if ok, _ := s.limiter.Allow(sender.ID); !ok {
		return Message{}, false, ErrRateLimited
	}
	var (
		msg     Message
		created bool
		source  *string
	)
	if !sender.IsAgent() {
		source = &from
	}
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var err error
		msg, created, err = s.insertMessage(ctx, tx, sender, conv, body, &clientID, ids, source)
		return err
	})
	if err != nil {
		return Message{}, false, err
	}
	if created {
		s.Publish(ctx, conv, msg)
	}
	return msg, created, nil
}

// SendInTx stores an agent's message inside the caller's transaction, without the send rate
// limit (outreach-v1.md: one send reaches many players). body must already be validated. After
// the transaction commits, the caller must call Publish.
func (s *Service) SendInTx(ctx context.Context, tx pgx.Tx, agent users.User, conv Ref, body string) (Message, error) {
	msg, _, err := s.insertMessage(ctx, tx, agent, conv, body, nil, nil, nil)
	return msg, err
}

// Publish delivers a committed new message in real time.
func (s *Service) Publish(ctx context.Context, conv Ref, msg Message) {
	if s.pub != nil {
		s.pub.MessageCreated(conv.CustomerID, msg)
		s.publishUpdated(ctx, conv.ID)
	}
}

// insertMessage stores a message in tx. clientID nil means no retry key. created is false when
// (sender, clientID) already existed and the stored message is returned instead.
func (s *Service) insertMessage(ctx context.Context, tx pgx.Tx, sender users.User, conv Ref, body string,
	clientID *string, ids []string, source *string) (msg Message, created bool, err error) {
	q := sqlc.New(tx)
	id, err := q.InsertMessage(ctx, sqlc.InsertMessageParams{
		ConversationID: conv.ID, SenderID: sender.ID, ClientID: clientID, Body: body, SentFrom: source})
	if errors.Is(err, pgx.ErrNoRows) && clientID != nil {
		// Conflict on (sender_id, client_id): a retry, or a concurrent duplicate that has
		// committed (ON CONFLICT waits for it). Return the stored message.
		row, err := q.GetMessageByClientID(ctx, sqlc.GetMessageByClientIDParams{SenderID: sender.ID, ClientID: clientID})
		if err != nil {
			return Message{}, false, fmt.Errorf("load existing message: %w", err)
		}
		if row.ConversationID != conv.ID {
			return Message{}, false, httpx.Validation("clientId was already used for another message.")
		}
		msg = msgFromRow(sqlc.GetMessageRow(row))
		return msg, false, s.withAttachments(ctx, q, []*Message{&msg})
	}
	if err != nil {
		return Message{}, false, err
	}
	for i, aid := range ids {
		n, err := q.LinkAttachment(ctx, sqlc.LinkAttachmentParams{
			MessageID: &id, Position: ptr(int16(i)), ID: aid, UploaderID: sender.ID})
		if err != nil {
			return Message{}, false, err
		}
		if n != 1 {
			return Message{}, false, errAttachmentUnavailable
		}
	}
	row, err := q.GetMessage(ctx, id)
	if err != nil {
		return Message{}, false, err
	}
	if err := q.TouchConversation(ctx, sqlc.TouchConversationParams{At: row.CreatedAt, ID: conv.ID}); err != nil {
		return Message{}, false, err
	}
	if sender.IsAgent() {
		if _, err := q.AutoAssignConversation(ctx, sqlc.AutoAssignConversationParams{AgentID: &sender.ID, ID: conv.ID}); err != nil {
			return Message{}, false, err
		}
		_, err = q.MoveAgentReadMarker(ctx, sqlc.MoveAgentReadMarkerParams{ID: conv.ID, MessageID: id})
	} else {
		if _, err := q.ReopenConversation(ctx, conv.ID); err != nil {
			return Message{}, false, err
		}
		_, err = q.MoveCustomerReadMarker(ctx, sqlc.MoveCustomerReadMarkerParams{ID: conv.ID, MessageID: id})
	}
	if err != nil {
		return Message{}, false, err
	}
	if s.PushDelay > 0 {
		if err := q.EnqueuePush(ctx, sqlc.EnqueuePushParams{ConversationID: conv.ID,
			FromCustomer: !sender.IsAgent(), RunAfter: time.Now().Add(s.PushDelay)}); err != nil {
			return Message{}, false, err
		}
	}
	msg = msgFromRow(row)
	return msg, true, s.withAttachments(ctx, q, []*Message{&msg})
}

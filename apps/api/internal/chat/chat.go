// Package chat implements conversations and messages. Messages are committed before they are
// acknowledged or published to real-time subscribers.
package chat

import (
	"context"
	"errors"
	"fmt"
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
	ID             string    `json:"id"`
	ConversationID string    `json:"conversationId"`
	ClientID       *string   `json:"clientId"`
	Sender         Sender    `json:"sender"`
	Body           string    `json:"body"`
	CreatedAt      time.Time `json:"createdAt"`
}

// Customer is the conversation owner as shown in Conversation.
type Customer struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Email     string  `json:"email"`
	AvatarURL *string `json:"avatarUrl"`
}

// Conversation is the contract type Conversation.
type Conversation struct {
	ID            string     `json:"id"`
	Customer      Customer   `json:"customer"`
	Status        string     `json:"status"`
	LastMessageAt *time.Time `json:"lastMessageAt"`
	CreatedAt     time.Time  `json:"createdAt"`
}

// Publisher receives committed messages for real-time delivery.
type Publisher interface {
	MessageCreated(customerID string, m Message)
}

// Service holds chat logic.
type Service struct {
	pool    *pgxpool.Pool
	pub     Publisher
	limiter *auth.Limiter
}

// NewService creates a chat service. pub may be nil.
func NewService(pool *pgxpool.Pool, pub Publisher) *Service {
	return &Service{pool: pool, pub: pub, limiter: auth.NewLimiter(SendLimit, SendWindow)}
}

// ErrRateLimited is returned when a user sends too many messages.
var ErrRateLimited = &httpx.Error{Status: http.StatusTooManyRequests, Code: httpx.CodeRateLimited,
	Message: "You are sending messages too quickly. Please wait a moment."}

func convFromRow(r sqlc.GetConversationRow) Conversation {
	c := Conversation{
		ID:        r.ID,
		Customer:  Customer{ID: r.CustomerID, Name: r.CustomerName, Email: r.CustomerEmail, AvatarURL: r.CustomerAvatarUrl},
		Status:    r.Status,
		CreatedAt: r.CreatedAt.UTC(),
	}
	if r.LastMessageAt != nil {
		t := r.LastMessageAt.UTC()
		c.LastMessageAt = &t
	}
	return c
}

func msgFromRow(r sqlc.GetMessageRow) Message {
	return Message{
		ID: r.ID, ConversationID: r.ConversationID, ClientID: r.ClientID, Body: r.Body, CreatedAt: r.CreatedAt.UTC(),
		Sender: Sender{ID: r.SenderID, Name: r.SenderName, AvatarURL: r.SenderAvatarUrl, Role: r.SenderRole},
	}
}

// CustomerConversation returns the customer's conversation, creating it on first use.
func (s *Service) CustomerConversation(ctx context.Context, u users.User) (Conversation, error) {
	if u.IsAgent() {
		return Conversation{}, httpx.ErrForbidden
	}
	q := sqlc.New(s.pool)
	if err := q.EnsureConversation(ctx, u.ID); err != nil {
		return Conversation{}, err
	}
	row, err := q.GetConversationByCustomer(ctx, u.ID)
	if err != nil {
		return Conversation{}, err
	}
	return convFromRow(sqlc.GetConversationRow(row)), nil
}

// Conversation returns a conversation by ID (agents).
func (s *Service) Conversation(ctx context.Context, id string) (Conversation, error) {
	if !httpx.IsUUID(id) {
		return Conversation{}, httpx.ErrNotFound
	}
	row, err := sqlc.New(s.pool).GetConversation(ctx, strings.ToLower(id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Conversation{}, httpx.ErrNotFound
	}
	if err != nil {
		return Conversation{}, err
	}
	return convFromRow(row), nil
}

// ListConversations returns conversations, newest activity first.
func (s *Service) ListConversations(ctx context.Context, limit int) ([]Conversation, error) {
	rows, err := sqlc.New(s.pool).ListConversations(ctx, int32(limit))
	if err != nil {
		return nil, err
	}
	out := make([]Conversation, 0, len(rows))
	for _, r := range rows {
		out = append(out, convFromRow(sqlc.GetConversationRow(r)))
	}
	return out, nil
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
	for _, r := range rows {
		out = append(out, msgFromRow(r))
	}
	if p.After == "" { // queried newest first
		slices.Reverse(out)
	}
	return out, hasMore, nil
}

// ValidateBody trims and checks a message body.
func ValidateBody(body string) (string, error) {
	body = strings.TrimSpace(body)
	if !utf8.ValidString(body) {
		return "", httpx.Validation("Message must be valid text.")
	}
	n := utf8.RuneCountInString(body)
	if n == 0 {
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

// Send stores a message from sender in conv. It is idempotent per (sender, clientID): a
// retry returns the stored message with created=false and is not published again.
// The message is committed before it is returned or published.
func (s *Service) Send(ctx context.Context, sender users.User, conv Conversation, body, clientID string) (Message, bool, error) {
	body, err := ValidateBody(body)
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
	)
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		id, err := q.InsertMessage(ctx, sqlc.InsertMessageParams{
			ConversationID: conv.ID, SenderID: sender.ID, ClientID: &clientID, Body: body})
		if errors.Is(err, pgx.ErrNoRows) {
			// Conflict on (sender_id, client_id): a retry, or a concurrent duplicate that has
			// committed (ON CONFLICT waits for it). Return the stored message.
			row, err := q.GetMessageByClientID(ctx, sqlc.GetMessageByClientIDParams{SenderID: sender.ID, ClientID: &clientID})
			if err != nil {
				return fmt.Errorf("load existing message: %w", err)
			}
			if row.ConversationID != conv.ID {
				return httpx.Validation("clientId was already used for another message.")
			}
			msg = msgFromRow(sqlc.GetMessageRow(row))
			return nil
		}
		if err != nil {
			return err
		}
		row, err := q.GetMessage(ctx, id)
		if err != nil {
			return err
		}
		if err := q.TouchConversation(ctx, sqlc.TouchConversationParams{At: row.CreatedAt, ID: conv.ID}); err != nil {
			return err
		}
		msg, created = msgFromRow(row), true
		return nil
	})
	if err != nil {
		return Message{}, false, err
	}
	if created && s.pub != nil {
		s.pub.MessageCreated(conv.Customer.ID, msg)
	}
	return msg, created, nil
}

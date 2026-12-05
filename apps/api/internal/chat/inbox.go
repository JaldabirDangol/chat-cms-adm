package chat

import (
	"context"
	"encoding/base64"
	"errors"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
	"lqz/api/internal/users"
)

// Inbox views (docs/api/agent-v1.md). Every view covers open and closed conversations.
const (
	ViewAll        = "all"
	ViewUnassigned = "unassigned"
	ViewMine       = "mine"
	ViewUnread     = "unread"
)

// Inbox list limits.
const (
	DefaultInboxLimit = 30
	maxQueryRunes     = 200
)

func convFromRow(r sqlc.GetConversationViewRow) Conversation {
	c := Conversation{
		ID:                        r.ID,
		Customer:                  Customer{ID: r.CustomerID, Name: r.CustomerName, Email: r.CustomerEmail, AvatarURL: r.CustomerAvatarUrl, Nickname: r.CustomerNickname, ScamAlert: r.CustomerScamAlert},
		Status:                    r.Status,
		LastMessageAt:             utcPtr(r.LastMessageAt),
		CustomerLastReadMessageID: r.CustomerLastReadMessageID,
		AgentLastReadMessageID:    r.AgentLastReadMessageID,
		ClosedAt:                  utcPtr(r.ClosedAt),
		CreatedAt:                 r.CreatedAt.UTC(),
		customerUnread:            int(r.CustomerUnread),
		agentUnread:               int(r.AgentUnread),
	}
	if r.AgentID != nil {
		c.AssignedAgent = &AgentRef{ID: *r.AgentID, Name: deref(r.AgentName), AvatarURL: r.AgentAvatarUrl}
	}
	if r.LastID != nil && r.LastSenderID != nil {
		c.LastMessage = &Message{
			ID: *r.LastID, ConversationID: r.ID, ClientID: r.LastClientID, Body: deref(r.LastBody),
			Attachments: []Attachment{},
			CreatedAt:   utcPtr(r.LastCreatedAt).UTC(),
			Sender:      Sender{ID: *r.LastSenderID, Name: deref(r.LastSenderName), AvatarURL: r.LastSenderAvatarUrl, Role: deref(r.LastSenderRole)},
		}
	}
	return c
}

func utcPtr(t *time.Time) *time.Time {
	if t == nil {
		return nil
	}
	u := t.UTC()
	return &u
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// load returns a conversation with both sides' unread counts.
func (s *Service) load(ctx context.Context, id string) (Conversation, error) {
	row, err := sqlc.New(s.pool).GetConversationView(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return Conversation{}, httpx.ErrNotFound
	}
	if err != nil {
		return Conversation{}, err
	}
	cs := []Conversation{convFromRow(row)}
	if err := s.attachLast(ctx, cs); err != nil {
		return Conversation{}, err
	}
	return cs[0], nil
}

// attachLast fills the attachments of each conversation's last message (list previews).
func (s *Service) attachLast(ctx context.Context, cs []Conversation) error {
	var msgs []*Message
	for i := range cs {
		if cs[i].LastMessage != nil {
			msgs = append(msgs, cs[i].LastMessage)
		}
	}
	return s.withAttachments(ctx, sqlc.New(s.pool), msgs)
}

// publishUpdated loads a committed conversation and publishes conversation.updated. It is
// best effort: the change is already committed and clients refetch on reconnect.
func (s *Service) publishUpdated(ctx context.Context, id string) {
	if s.pub == nil {
		return
	}
	c, err := s.load(context.WithoutCancel(ctx), id)
	if err != nil {
		s.log.Error("load conversation for broadcast", "conversation", id, "err", err)
		return
	}
	s.pub.ConversationUpdated(c)
}

// Conversation returns a conversation by ID as agents see it.
func (s *Service) Conversation(ctx context.Context, id string) (Conversation, error) {
	ref, err := s.ConversationRef(ctx, id)
	if err != nil {
		return Conversation{}, err
	}
	c, err := s.load(ctx, ref.ID)
	if err != nil {
		return Conversation{}, err
	}
	return c.ForAgent(), nil
}

// InboxQuery selects one page of the agent inbox.
type InboxQuery struct {
	View   string // ViewAll (default), ViewUnassigned, ViewMine, ViewUnread
	Q      string // customer name/email contains (case-insensitive)
	Cursor string // opaque, from a previous page's nextCursor
	Limit  int    // 0 → DefaultInboxLimit
}

// ListInbox returns one page of conversations as agent sees them, ordered by
// last_message_at desc, id desc, and the cursor of the next page (nil on the last page).
func (s *Service) ListInbox(ctx context.Context, agent users.User, in InboxQuery) ([]Conversation, *string, error) {
	if in.Limit == 0 {
		in.Limit = DefaultInboxLimit
	}
	if in.Limit < 1 || in.Limit > MaxLimit {
		return nil, nil, httpx.Validation("limit must be between 1 and %d.", MaxLimit)
	}
	p := sqlc.ListConversationViewsParams{RowLimit: int32(in.Limit + 1)}
	switch in.View {
	case "", ViewAll:
	case ViewUnassigned:
		p.UnassignedOnly = true
	case ViewMine:
		p.Assignee = &agent.ID
	case ViewUnread:
		p.UnreadOnly = true
	default:
		return nil, nil, httpx.Validation("view must be all, unread, unassigned or mine.")
	}
	if q := strings.TrimSpace(in.Q); q != "" {
		if !utf8.ValidString(q) || utf8.RuneCountInString(q) > maxQueryRunes || strings.ContainsRune(q, 0) {
			return nil, nil, httpx.Validation("q must be at most %d characters of text.", maxQueryRunes)
		}
		pattern := "%" + likeEscaper.Replace(q) + "%"
		p.Pattern = &pattern
	}
	if in.Cursor != "" {
		at, id, ok := decodeCursor(in.Cursor)
		if !ok {
			return nil, nil, httpx.Validation("cursor is invalid.")
		}
		p.CursorAt, p.CursorID = &at, &id
	}
	rows, err := sqlc.New(s.pool).ListConversationViews(ctx, p)
	if err != nil {
		return nil, nil, err
	}
	var next *string
	if len(rows) > in.Limit {
		rows = rows[:in.Limit]
		last := rows[len(rows)-1]
		c := encodeCursor(*last.LastMessageAt, last.ID)
		next = &c
	}
	out := make([]Conversation, 0, len(rows))
	for _, r := range rows {
		out = append(out, convFromRow(sqlc.GetConversationViewRow(r)).ForAgent())
	}
	if err := s.attachLast(ctx, out); err != nil {
		return nil, nil, err
	}
	return out, next, nil
}

// likeEscaper escapes LIKE wildcards (backslash is PostgreSQL's default escape character).
var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// Cursors are base64url("<unix microseconds>:<conversation id>"): opaque to clients, exact
// for PostgreSQL's microsecond timestamps.
func encodeCursor(at time.Time, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(at.UnixMicro(), 10) + ":" + id))
}

func decodeCursor(c string) (time.Time, string, bool) {
	if len(c) > 128 {
		return time.Time{}, "", false
	}
	b, err := base64.RawURLEncoding.DecodeString(c)
	if err != nil {
		return time.Time{}, "", false
	}
	us, id, ok := strings.Cut(string(b), ":")
	n, err := strconv.ParseInt(us, 10, 64)
	if !ok || err != nil || !httpx.IsUUID(id) {
		return time.Time{}, "", false
	}
	return time.UnixMicro(n).UTC(), strings.ToLower(id), true
}

// InboxCounts is the response of GET /api/agent/conversations/counts.
type InboxCounts struct {
	All        int `json:"all"`
	Unassigned int `json:"unassigned"`
	Mine       int `json:"mine"`
	Unread     int `json:"unread"`
}

// Counts returns the conversation counts for agent's inbox tabs.
func (s *Service) Counts(ctx context.Context, agent users.User) (InboxCounts, error) {
	r, err := sqlc.New(s.pool).CountInbox(ctx, agent.ID)
	if err != nil {
		return InboxCounts{}, err
	}
	return InboxCounts{All: int(r.AllConversations), Unassigned: int(r.Unassigned), Mine: int(r.Mine), Unread: int(r.Unread)}, nil
}

// change runs one state change for conversation id and, if it changed anything, publishes
// conversation.updated after commit. It returns the conversation as agents see it.
func (s *Service) change(ctx context.Context, id string, fn func(q *sqlc.Queries, id string) (int64, error)) (Conversation, error) {
	ref, err := s.ConversationRef(ctx, id)
	if err != nil {
		return Conversation{}, err
	}
	n, err := fn(sqlc.New(s.pool), ref.ID)
	if err != nil {
		return Conversation{}, err
	}
	c, err := s.load(ctx, ref.ID)
	if err != nil {
		return Conversation{}, err
	}
	if n > 0 && s.pub != nil {
		s.pub.ConversationUpdated(c)
	}
	return c.ForAgent(), nil
}

// Assign sets (agentID non-nil) or clears the assignee. The target must be an agent (422).
func (s *Service) Assign(ctx context.Context, id string, agentID *string) (Conversation, error) {
	if agentID != nil {
		if !httpx.IsUUID(*agentID) {
			return Conversation{}, httpx.Validation("agentId must be an agent's id.")
		}
		a := strings.ToLower(*agentID)
		u, err := sqlc.New(s.pool).GetUser(ctx, a)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && u.Role != users.RoleAgent) {
			return Conversation{}, httpx.Validation("agentId must be an agent's id.")
		}
		if err != nil {
			return Conversation{}, err
		}
		agentID = &a
	}
	return s.change(ctx, id, func(q *sqlc.Queries, id string) (int64, error) {
		return q.AssignConversation(ctx, sqlc.AssignConversationParams{AgentID: agentID, ID: id})
	})
}

// Close closes a conversation (idempotent).
func (s *Service) Close(ctx context.Context, agent users.User, id string) (Conversation, error) {
	return s.change(ctx, id, func(q *sqlc.Queries, id string) (int64, error) {
		return q.CloseConversation(ctx, sqlc.CloseConversationParams{ClosedBy: &agent.ID, ID: id})
	})
}

// Reopen reopens a conversation (idempotent).
func (s *Service) Reopen(ctx context.Context, id string) (Conversation, error) {
	return s.change(ctx, id, func(q *sqlc.Queries, id string) (int64, error) {
		return q.ReopenConversation(ctx, id)
	})
}

// MarkRead moves reader's side's read marker to messageID, which must be a message of conv
// (422 otherwise). Markers only move forward: an older message is accepted without change.
func (s *Service) MarkRead(ctx context.Context, reader users.User, conv Ref, messageID string) error {
	if !httpx.IsUUID(messageID) {
		return httpx.Validation("messageId must be a message id.")
	}
	q := sqlc.New(s.pool)
	m, err := q.GetMessage(ctx, strings.ToLower(messageID))
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && m.ConversationID != conv.ID) {
		return httpx.Validation("messageId does not refer to a message in this conversation.")
	}
	if err != nil {
		return err
	}
	var n int64
	if reader.IsAgent() {
		n, err = q.MoveAgentReadMarker(ctx, sqlc.MoveAgentReadMarkerParams{ID: conv.ID, MessageID: m.ID})
	} else {
		n, err = q.MoveCustomerReadMarker(ctx, sqlc.MoveCustomerReadMarkerParams{ID: conv.ID, MessageID: m.ID})
	}
	if err != nil {
		return err
	}
	if n > 0 {
		s.publishUpdated(ctx, conv.ID)
	}
	return nil
}

// CustomerProfile is the contract type CustomerProfile.
type CustomerProfile struct {
	ID             string     `json:"id"`
	Name           string     `json:"name"`
	Email          string     `json:"email"`
	AvatarURL      *string    `json:"avatarUrl"`
	CreatedAt      time.Time  `json:"createdAt"`
	ConversationID *string    `json:"conversationId"`
	MessageCount   int        `json:"messageCount"`
	FirstMessageAt *time.Time `json:"firstMessageAt"`
	Notes          Notes      `json:"notes"`
}

// CustomerProfile returns a customer's profile (agents). Unknown IDs and non-customers → 404.
func (s *Service) CustomerProfile(ctx context.Context, id string) (CustomerProfile, error) {
	if !httpx.IsUUID(id) {
		return CustomerProfile{}, httpx.ErrNotFound
	}
	r, err := sqlc.New(s.pool).GetCustomerProfile(ctx, strings.ToLower(id))
	if errors.Is(err, pgx.ErrNoRows) {
		return CustomerProfile{}, httpx.ErrNotFound
	}
	if err != nil {
		return CustomerProfile{}, err
	}
	notes, err := s.notes(ctx, r.ID)
	if err != nil {
		return CustomerProfile{}, err
	}
	return CustomerProfile{ID: r.ID, Name: r.Name, Email: r.Email, AvatarURL: r.AvatarUrl, CreatedAt: r.CreatedAt.UTC(),
		ConversationID: r.ConversationID, MessageCount: int(r.MessageCount), FirstMessageAt: utcPtr(r.FirstMessageAt),
		Notes: notes}, nil
}

// ConversationOwner returns the customer of conversation id (realtime: agents' typing).
func (s *Service) ConversationOwner(ctx context.Context, id string) (string, error) {
	ref, err := s.ConversationRef(ctx, id)
	return ref.CustomerID, err
}

// CustomerConversationID returns the customer's conversation without creating it
// (realtime: customers' typing). httpx.ErrNotFound if it does not exist yet.
func (s *Service) CustomerConversationID(ctx context.Context, customerID string) (string, error) {
	id, err := sqlc.New(s.pool).ConversationIDByCustomer(ctx, customerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", httpx.ErrNotFound
	}
	return id, err
}

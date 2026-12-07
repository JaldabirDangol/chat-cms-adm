package chat

import (
	"context"
	"time"

	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
)

// QuietDays are the periods the quiet players list accepts (docs/api/agent-v1.md). The
// screens offer 7, 15, 30, 60, 90; 14 stays for apps installed before 15 replaced it.
var QuietDays = []int{7, 14, 15, 30, 60, 90}

// QuietCustomer is the contract type QuietCustomer.
type QuietCustomer struct {
	ID             string    `json:"id"`
	Name           string    `json:"name"`
	Email          string    `json:"email"`
	AvatarURL      *string   `json:"avatarUrl"`
	ConversationID string    `json:"conversationId"`
	LastMessageAt  time.Time `json:"lastMessageAt"` // the customer's own last message
	// Outreach (docs/api/outreach-v1.md): last time reached per channel, and email opt-out.
	LastReached       LastReached `json:"lastReached"`
	EmailUnsubscribed bool        `json:"emailUnsubscribed"`
}

// LastReached is when a player was last reached on each outreach channel.
type LastReached struct {
	Chat  *time.Time `json:"chat"`
	Email *time.Time `json:"email"`
}

// QuietQuery selects one page of quiet players.
type QuietQuery struct {
	Days   int    // one of QuietDays
	Cursor string // opaque, from a previous page's nextCursor
	Limit  int    // 0 → DefaultInboxLimit
}

// QuietCustomers lists customers whose own last message is older than in.Days days, most
// recently quiet first, with the total number of matches and the next page's cursor.
func (s *Service) QuietCustomers(ctx context.Context, in QuietQuery, now time.Time) ([]QuietCustomer, int, *string, error) {
	if in.Limit == 0 {
		in.Limit = DefaultInboxLimit
	}
	if in.Limit < 1 || in.Limit > MaxLimit {
		return nil, 0, nil, httpx.Validation("limit must be between 1 and %d.", MaxLimit)
	}
	valid := false
	for _, d := range QuietDays {
		valid = valid || d == in.Days
	}
	if !valid {
		return nil, 0, nil, httpx.Validation("days must be 7, 15, 30, 60 or 90.")
	}
	cutoff := now.AddDate(0, 0, -in.Days)
	p := sqlc.ListQuietCustomersParams{Cutoff: cutoff, RowLimit: int32(in.Limit + 1)}
	if in.Cursor != "" {
		at, id, ok := decodeCursor(in.Cursor)
		if !ok {
			return nil, 0, nil, httpx.Validation("cursor is invalid.")
		}
		p.CursorAt, p.CursorID = &at, &id
	}
	q := sqlc.New(s.pool)
	rows, err := q.ListQuietCustomers(ctx, p)
	if err != nil {
		return nil, 0, nil, err
	}
	total, err := q.CountQuietCustomers(ctx, cutoff)
	if err != nil {
		return nil, 0, nil, err
	}
	var next *string
	if len(rows) > in.Limit {
		rows = rows[:in.Limit]
		last := rows[len(rows)-1]
		c := encodeCursor(last.LastMessageAt, last.ID)
		next = &c
	}
	out := make([]QuietCustomer, 0, len(rows))
	for _, r := range rows {
		out = append(out, QuietCustomer{ID: r.ID, Name: r.Name, Email: r.Email, AvatarURL: r.AvatarUrl,
			ConversationID: r.ConversationID, LastMessageAt: r.LastMessageAt.UTC(),
			LastReached:       LastReached{Chat: utcPtr(r.LastReachedChat), Email: utcPtr(r.LastReachedEmail)},
			EmailUnsubscribed: r.EmailUnsubscribed})
	}
	return out, int(total), next, nil
}

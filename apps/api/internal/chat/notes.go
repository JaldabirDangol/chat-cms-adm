package chat

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
	"lqz/api/internal/users"
)

// Note limits (docs/api/notes-v1.md).
const (
	MaxNicknameRunes = 60
	MaxNoteRunes     = 2000
	MaxScamReason    = 500
)

// ScamAlert marks a customer as a known scammer (agents only).
type ScamAlert struct {
	Reason    *string   `json:"reason"`
	FlaggedAt time.Time `json:"flaggedAt"`
	FlaggedBy *AgentRef `json:"flaggedBy"`
}

// Notes is the contract type CustomerNotes (agents' view).
type Notes struct {
	Nickname              *string    `json:"nickname"`
	AgentNote             *string    `json:"agentNote"`
	AgentNoteUpdatedAt    *time.Time `json:"agentNoteUpdatedAt"`
	AgentNoteUpdatedBy    *AgentRef  `json:"agentNoteUpdatedBy"`
	CustomerNote          *string    `json:"customerNote"`
	CustomerNoteUpdatedAt *time.Time `json:"customerNoteUpdatedAt"`
	ScamAlert             *ScamAlert `json:"scamAlert"`
}

// CustomerNote is what a customer sees: only their own note.
type CustomerNote struct {
	Note      *string    `json:"note"`
	UpdatedAt *time.Time `json:"updatedAt"`
}

// NotesUpdate is a partial update by an agent: nil fields are unchanged; a non-nil pointer to
// nil (or blank text) clears.
type NotesUpdate struct {
	Nickname  **string
	AgentNote **string
}

// cleanText trims and validates optional text; blank → nil.
func cleanText(v *string, field string, max int) (*string, error) {
	if v == nil {
		return nil, nil
	}
	t := strings.TrimSpace(*v)
	if !utf8.ValidString(t) || strings.ContainsRune(t, 0) {
		return nil, httpx.Validation("%s must be plain text.", field)
	}
	if utf8.RuneCountInString(t) > max {
		return nil, httpx.Validation("%s can be up to %d characters.", field, max)
	}
	if t == "" {
		return nil, nil
	}
	return &t, nil
}

func (s *Service) notes(ctx context.Context, customerID string) (Notes, error) {
	r, err := sqlc.New(s.pool).GetCustomerNotes(ctx, customerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Notes{}, nil
	}
	if err != nil {
		return Notes{}, err
	}
	n := Notes{Nickname: r.Nickname, AgentNote: r.AgentNote, AgentNoteUpdatedAt: utcPtr(r.AgentNoteUpdatedAt),
		CustomerNote: r.CustomerNote, CustomerNoteUpdatedAt: utcPtr(r.CustomerNoteUpdatedAt)}
	if r.AgentNoteByID != nil {
		n.AgentNoteUpdatedBy = &AgentRef{ID: *r.AgentNoteByID, Name: deref(r.AgentNoteByName), AvatarURL: r.AgentNoteByAvatarUrl}
	}
	if r.ScamFlaggedAt != nil {
		n.ScamAlert = &ScamAlert{Reason: r.ScamReason, FlaggedAt: r.ScamFlaggedAt.UTC()}
		if r.ScamByID != nil {
			n.ScamAlert.FlaggedBy = &AgentRef{ID: *r.ScamByID, Name: deref(r.ScamByName), AvatarURL: r.ScamByAvatarUrl}
		}
	}
	return n, nil
}

// customerByID checks that id is a customer (404 otherwise) and returns the canonical id.
func (s *Service) customerByID(ctx context.Context, id string) (string, error) {
	if !httpx.IsUUID(id) {
		return "", httpx.ErrNotFound
	}
	u, err := sqlc.New(s.pool).GetUser(ctx, strings.ToLower(id))
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && u.Role != users.RoleCustomer) {
		return "", httpx.ErrNotFound
	}
	if err != nil {
		return "", err
	}
	return u.ID, nil
}

// UpdateNotes sets a customer's nickname and/or team note (agents).
func (s *Service) UpdateNotes(ctx context.Context, agent users.User, customerID string, in NotesUpdate) (Notes, error) {
	id, err := s.customerByID(ctx, customerID)
	if err != nil {
		return Notes{}, err
	}
	var nick, note *string
	if in.Nickname != nil {
		if nick, err = cleanText(*in.Nickname, "Nickname", MaxNicknameRunes); err != nil {
			return Notes{}, err
		}
		if nick != nil && strings.ContainsAny(*nick, "\r\n") {
			return Notes{}, httpx.Validation("Nickname must be a single line.")
		}
	}
	if in.AgentNote != nil {
		if note, err = cleanText(*in.AgentNote, "Note", MaxNoteRunes); err != nil {
			return Notes{}, err
		}
	}
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		if in.Nickname != nil {
			if err := q.SetNickname(ctx, sqlc.SetNicknameParams{CustomerID: id, Nickname: nick}); err != nil {
				return err
			}
		}
		if in.AgentNote != nil {
			if err := q.SetAgentNote(ctx, sqlc.SetAgentNoteParams{CustomerID: id, Note: note, AgentID: &agent.ID}); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return Notes{}, err
	}
	s.notesChanged(ctx, id, in.Nickname != nil)
	return s.notes(ctx, id)
}

// GetCustomerNote returns the customer's own note.
func (s *Service) GetCustomerNote(ctx context.Context, customer users.User) (CustomerNote, error) {
	n, err := s.notes(ctx, customer.ID)
	return CustomerNote{Note: n.CustomerNote, UpdatedAt: n.CustomerNoteUpdatedAt}, err
}

// SetCustomerNote saves the customer's own note (visible to agents).
func (s *Service) SetCustomerNote(ctx context.Context, customer users.User, note *string) (CustomerNote, error) {
	if customer.IsAgent() {
		return CustomerNote{}, httpx.ErrForbidden
	}
	clean, err := cleanText(note, "Note", MaxNoteRunes)
	if err != nil {
		return CustomerNote{}, err
	}
	if err := sqlc.New(s.pool).SetCustomerNote(ctx, sqlc.SetCustomerNoteParams{CustomerID: customer.ID, Note: clean}); err != nil {
		return CustomerNote{}, err
	}
	s.notesChanged(ctx, customer.ID, false)
	return s.GetCustomerNote(ctx, customer)
}

// notesChanged tells agents (best effort, after commit). A nickname also changes how the
// conversation is listed.
func (s *Service) notesChanged(ctx context.Context, customerID string, nickname bool) {
	if s.pub == nil {
		return
	}
	s.pub.CustomerUpdated(customerID)
	if !nickname {
		return
	}
	if convID, err := s.CustomerConversationID(ctx, customerID); err == nil {
		s.publishUpdated(ctx, convID)
	}
}

// SetScamAlert flags or unflags a customer as a scammer (agents). The reason is kept only
// while flagged; changing it keeps the original flag time and agent.
func (s *Service) SetScamAlert(ctx context.Context, agent users.User, customerID string, flagged bool, reason *string) (Notes, error) {
	id, err := s.customerByID(ctx, customerID)
	if err != nil {
		return Notes{}, err
	}
	q := sqlc.New(s.pool)
	if flagged {
		clean, err := cleanText(reason, "Reason", MaxScamReason)
		if err != nil {
			return Notes{}, err
		}
		err = q.SetScamAlert(ctx, sqlc.SetScamAlertParams{CustomerID: id, AgentID: &agent.ID, Reason: clean})
		if err != nil {
			return Notes{}, err
		}
	} else if err := q.ClearScamAlert(ctx, id); err != nil {
		return Notes{}, err
	}
	s.notesChanged(ctx, id, true)
	return s.notes(ctx, id)
}

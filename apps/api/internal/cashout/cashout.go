// Package cashout stores players' payout tags and the team's cashout list
// (docs/api/cashout-v1.md).
package cashout

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/auth"
	"lqz/api/internal/chat"
	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
	"lqz/api/internal/media"
	"lqz/api/internal/storage"
	"lqz/api/internal/users"
)

// Limits.
const (
	MaxUploadBytes   = 2 << 20
	MaxAmountCents   = 100_000_000
	maxNameLen       = 60
	MaxTags          = 5
	maxNoteLen       = 500
	changeLimit      = 20
	changeLimitEvery = 10 * time.Minute
)

// Statuses of a Cashout.
const (
	StatusPending = "pending"
	StatusCleared = "cleared"
)

var (
	// ErrTooLarge is returned for images over MaxUploadBytes.
	ErrTooLarge = httpx.Errorf(http.StatusRequestEntityTooLarge, httpx.CodeValidation,
		"This image is too large. The limit is 2 MB.")
	errRateLimited = &httpx.Error{Status: http.StatusTooManyRequests, Code: httpx.CodeRateLimited,
		Message: "Too many changes. Please wait a few minutes."}
	errAlreadyPending = httpx.Errorf(http.StatusConflict, httpx.CodeConflict,
		"This player is already in cashout. Clear it first.")
)

// PayoutTag is the contract type PayoutTag.
type PayoutTag struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	ImageURL  *string   `json:"imageUrl"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// CashoutCustomer is the player on a Cashout.
type CashoutCustomer struct {
	ID         string      `json:"id"`
	Name       string      `json:"name"`
	AvatarURL  *string     `json:"avatarUrl"`
	PayoutTags []PayoutTag `json:"payoutTags"`
}

// Cashout is the contract type Cashout.
type Cashout struct {
	ID             string          `json:"id"`
	Customer       CashoutCustomer `json:"customer"`
	ConversationID *string         `json:"conversationId"`
	AmountCents    int64           `json:"amountCents"`
	Note           *string         `json:"note"`
	Status         string          `json:"status"`
	CreatedAt      time.Time       `json:"createdAt"`
	CreatedBy      *chat.AgentRef  `json:"createdBy"`
	ClearedAt      *time.Time      `json:"clearedAt"`
	ClearedBy      *chat.AgentRef  `json:"clearedBy"`
}

// Service keeps tags and cashouts.
type Service struct {
	pool    *pgxpool.Pool
	store   storage.Store
	log     *slog.Logger
	limiter *auth.Limiter
}

// NewService creates a service. Images share the attachment store (ids are random UUIDs).
func NewService(pool *pgxpool.Pool, store storage.Store, log *slog.Logger) *Service {
	return &Service{pool: pool, store: store, log: log, limiter: auth.NewLimiter(changeLimit, changeLimitEvery)}
}

func tagFrom(id, name string, fileID *string, at time.Time) PayoutTag {
	t := PayoutTag{ID: id, Name: name, UpdatedAt: at.UTC()}
	if fileID != nil {
		u := "/api/payout-tags/" + *fileID
		t.ImageURL = &u
	}
	return t
}

// tagsFor loads the tags of the given customers, grouped by customer, oldest first.
func (s *Service) tagsFor(ctx context.Context, customerIDs []string) (map[string][]PayoutTag, error) {
	out := make(map[string][]PayoutTag, len(customerIDs))
	if len(customerIDs) == 0 {
		return out, nil
	}
	rows, err := sqlc.New(s.pool).ListPayoutTags(ctx, customerIDs)
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		out[r.CustomerID] = append(out[r.CustomerID], tagFrom(r.ID, r.Name, r.FileID, r.UpdatedAt))
	}
	return out, nil
}

// Tags returns the customer's payout tags (never nil).
func (s *Service) Tags(ctx context.Context, customerID string) ([]PayoutTag, error) {
	m, err := s.tagsFor(ctx, []string{customerID})
	if err != nil {
		return nil, err
	}
	if t := m[customerID]; t != nil {
		return t, nil
	}
	return []PayoutTag{}, nil
}

// TagInput is a tag change: Image (when not nil) replaces the picture; RemoveImage drops it.
type TagInput struct {
	Name        string
	Image       []byte
	RemoveImage bool
}

func (s *Service) checkTagInput(u users.User, in TagInput) (string, *media.File, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" || utf8.RuneCountInString(name) > maxNameLen {
		return "", nil, httpx.Validation("Enter your tag name (1 to %d characters).", maxNameLen)
	}
	if ok, _ := s.limiter.Allow(u.ID); !ok {
		return "", nil, errRateLimited
	}
	if in.Image == nil {
		return name, nil, nil
	}
	if len(in.Image) > MaxUploadBytes {
		return "", nil, ErrTooLarge
	}
	f, err := media.Inspect(in.Image)
	if errors.Is(err, media.ErrNotAllowed) || (err == nil && f.Kind != media.KindImage) {
		return "", nil, httpx.Validation("Choose an image: JPEG, PNG, GIF or WebP.")
	}
	if err != nil {
		return "", nil, httpx.Validation("This image could not be read.")
	}
	return name, &f, nil
}

// AddTag adds a tag (at most MaxTags per player).
func (s *Service) AddTag(ctx context.Context, u users.User, in TagInput) (PayoutTag, error) {
	name, img, err := s.checkTagInput(u, in)
	if err != nil {
		return PayoutTag{}, err
	}
	var newID string
	var out PayoutTag
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		if err := q.LockPayoutTagOwner(ctx, u.ID); err != nil {
			return err
		}
		n, err := q.CountPayoutTags(ctx, u.ID)
		if err != nil {
			return err
		}
		if n >= MaxTags {
			return httpx.Errorf(http.StatusConflict, httpx.CodeConflict,
				"You can keep up to %d tags. Remove one first.", MaxTags)
		}
		var fileID, ct *string
		if img != nil {
			if err := tx.QueryRow(ctx, "SELECT gen_random_uuid()::text").Scan(&newID); err != nil {
				return err
			}
			c := img.ContentType
			fileID, ct = &newID, &c
		}
		r, err := q.InsertPayoutTag(ctx, sqlc.InsertPayoutTagParams{
			CustomerID: u.ID, Name: name, FileID: fileID, ContentType: ct})
		if err != nil {
			return err
		}
		if img != nil {
			if err := s.store.Put(newID, img.Data); err != nil {
				return fmt.Errorf("store payout image: %w", err)
			}
		}
		out = tagFrom(r.ID, r.Name, r.FileID, r.UpdatedAt)
		return nil
	})
	if err != nil {
		if newID != "" {
			_ = s.store.Delete(newID)
		}
		return PayoutTag{}, err
	}
	return out, nil
}

// UpdateTag renames a tag and/or replaces or removes its image. Not the player's → 404.
func (s *Service) UpdateTag(ctx context.Context, u users.User, id string, in TagInput) (PayoutTag, error) {
	if !httpx.IsUUID(id) {
		return PayoutTag{}, httpx.ErrNotFound
	}
	id = strings.ToLower(id)
	name, img, err := s.checkTagInput(u, in)
	if err != nil {
		return PayoutTag{}, err
	}
	var newID string
	var oldFile *string
	var out PayoutTag
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		cur, err := q.LockPayoutTag(ctx, sqlc.LockPayoutTagParams{ID: id, CustomerID: u.ID})
		if errors.Is(err, pgx.ErrNoRows) {
			return httpx.ErrNotFound
		}
		if err != nil {
			return err
		}
		fileID, ct := cur.FileID, cur.ContentType
		switch {
		case img != nil:
			if err := tx.QueryRow(ctx, "SELECT gen_random_uuid()::text").Scan(&newID); err != nil {
				return err
			}
			c := img.ContentType
			fileID, ct = &newID, &c
		case in.RemoveImage:
			fileID, ct = nil, nil
		}
		r, err := q.UpdatePayoutTag(ctx, sqlc.UpdatePayoutTagParams{
			ID: id, CustomerID: u.ID, Name: name, FileID: fileID, ContentType: ct})
		if err != nil {
			return err
		}
		if img != nil {
			if err := s.store.Put(newID, img.Data); err != nil {
				return fmt.Errorf("store payout image: %w", err)
			}
		}
		if cur.FileID != nil && (fileID == nil || *fileID != *cur.FileID) {
			oldFile = cur.FileID
		}
		out = tagFrom(r.ID, r.Name, r.FileID, r.UpdatedAt)
		return nil
	})
	if err != nil {
		if newID != "" {
			_ = s.store.Delete(newID)
		}
		return PayoutTag{}, err
	}
	s.deleteFile(oldFile)
	return out, nil
}

// DeleteTag removes a tag and its image. Removing nothing is fine.
func (s *Service) DeleteTag(ctx context.Context, u users.User, id string) error {
	if !httpx.IsUUID(id) {
		return nil
	}
	id = strings.ToLower(id)
	if ok, _ := s.limiter.Allow(u.ID); !ok {
		return errRateLimited
	}
	var oldFile *string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		cur, err := q.LockPayoutTag(ctx, sqlc.LockPayoutTagParams{ID: id, CustomerID: u.ID})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		oldFile = cur.FileID
		return q.DeletePayoutTag(ctx, sqlc.DeletePayoutTagParams{ID: id, CustomerID: u.ID})
	})
	if err != nil {
		return err
	}
	s.deleteFile(oldFile)
	return nil
}

func (s *Service) deleteFile(id *string) {
	if id == nil {
		return
	}
	if err := s.store.Delete(*id); err != nil {
		s.log.Warn("delete payout image", "file", *id, "err", err)
	}
}

// File is an open tag image.
type File struct {
	ContentType string
	Body        io.ReadCloser
}

// Open returns tag image id for viewer: agents and the owner only; anything else is 404.
func (s *Service) Open(ctx context.Context, viewer users.User, id string) (File, error) {
	if !httpx.IsUUID(id) {
		return File{}, httpx.ErrNotFound
	}
	id = strings.ToLower(id)
	r, err := sqlc.New(s.pool).GetPayoutTagFile(ctx, &id)
	if errors.Is(err, pgx.ErrNoRows) {
		return File{}, httpx.ErrNotFound
	}
	if err != nil {
		return File{}, err
	}
	if !viewer.IsAgent() && viewer.ID != r.CustomerID {
		return File{}, httpx.ErrNotFound
	}
	body, err := s.store.Open(id)
	if err != nil {
		return File{}, fmt.Errorf("open payout image %s: %w", id, err)
	}
	ct := "application/octet-stream"
	if r.ContentType != nil {
		ct = *r.ContentType
	}
	return File{ContentType: ct, Body: body}, nil
}

func agentRef(id, name *string) *chat.AgentRef {
	if id == nil || name == nil {
		return nil
	}
	return &chat.AgentRef{ID: *id, Name: *name}
}

func fromRow(r sqlc.ListCashoutsRow) Cashout {
	c := Cashout{
		ID: r.ID, ConversationID: r.ConversationID, AmountCents: r.AmountCents, Note: r.Note,
		Status: StatusPending, CreatedAt: r.CreatedAt.UTC(),
		CreatedBy: agentRef(r.CreatedBy, r.CreatedByName), ClearedBy: agentRef(r.ClearedBy, r.ClearedByName),
		Customer: CashoutCustomer{ID: r.CustomerID, Name: r.CustomerName, AvatarURL: r.CustomerAvatarUrl},
	}
	if r.ClearedAt != nil {
		c.Status = StatusCleared
		t := r.ClearedAt.UTC()
		c.ClearedAt = &t
	}
	return c
}

// build maps rows to Cashouts with each player's tags.
func (s *Service) build(ctx context.Context, rows []sqlc.ListCashoutsRow) ([]Cashout, error) {
	ids := make([]string, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.CustomerID)
	}
	tags, err := s.tagsFor(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := make([]Cashout, 0, len(rows))
	for _, r := range rows {
		c := fromRow(r)
		c.Customer.PayoutTags = tags[r.CustomerID]
		if c.Customer.PayoutTags == nil {
			c.Customer.PayoutTags = []PayoutTag{}
		}
		out = append(out, c)
	}
	return out, nil
}

// List returns pending cashouts (oldest first) or the last cleared ones, and the pending count.
func (s *Service) List(ctx context.Context, status string) ([]Cashout, int, error) {
	if status == "" {
		status = StatusPending
	}
	if status != StatusPending && status != StatusCleared {
		return nil, 0, httpx.Validation("status must be pending or cleared.")
	}
	q := sqlc.New(s.pool)
	rows, err := q.ListCashouts(ctx, sqlc.ListCashoutsParams{Pending: status == StatusPending})
	if err != nil {
		return nil, 0, err
	}
	n, err := q.CountPendingCashouts(ctx)
	if err != nil {
		return nil, 0, err
	}
	out, err := s.build(ctx, rows)
	return out, int(n), err
}

// Pending returns the customer's pending cashout, or nil.
func (s *Service) Pending(ctx context.Context, customerID string) (*Cashout, error) {
	q := sqlc.New(s.pool)
	id, err := q.PendingCashoutForCustomer(ctx, customerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	c, err := s.get(ctx, id)
	return &c, err
}

func (s *Service) get(ctx context.Context, id string) (Cashout, error) {
	rows, err := sqlc.New(s.pool).ListCashouts(ctx, sqlc.ListCashoutsParams{ID: &id})
	if err != nil {
		return Cashout{}, err
	}
	if len(rows) == 0 {
		return Cashout{}, httpx.ErrNotFound
	}
	out, err := s.build(ctx, rows[:1])
	if err != nil {
		return Cashout{}, err
	}
	return out[0], nil
}

// Create puts the customer in cashout.
func (s *Service) Create(ctx context.Context, agent users.User, customerID string, amountCents int64, note string) (Cashout, error) {
	if !httpx.IsUUID(customerID) {
		return Cashout{}, httpx.ErrNotFound
	}
	if amountCents < 1 || amountCents > MaxAmountCents {
		return Cashout{}, httpx.Validation("Enter an amount above zero.")
	}
	note = strings.TrimSpace(note)
	if utf8.RuneCountInString(note) > maxNoteLen {
		return Cashout{}, httpx.Validation("The note can be at most %d characters.", maxNoteLen)
	}
	var np *string
	if note != "" {
		np = &note
	}
	customerID = strings.ToLower(customerID)
	var id string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		if _, err := q.GetCustomerProfile(ctx, customerID); errors.Is(err, pgx.ErrNoRows) {
			return httpx.ErrNotFound
		} else if err != nil {
			return err
		}
		var err error
		id, err = q.InsertCashout(ctx, sqlc.InsertCashoutParams{
			CustomerID: customerID, AmountCents: amountCents, Note: np, AgentID: &agent.ID})
		if errors.Is(err, pgx.ErrNoRows) {
			return errAlreadyPending
		}
		return err
	})
	if err != nil {
		return Cashout{}, err
	}
	return s.get(ctx, id)
}

// Clear marks the cashout done. Clearing a cleared one changes nothing.
func (s *Service) Clear(ctx context.Context, agent users.User, id string) (Cashout, error) {
	if !httpx.IsUUID(id) {
		return Cashout{}, httpx.ErrNotFound
	}
	id = strings.ToLower(id)
	if _, err := sqlc.New(s.pool).ClearCashout(ctx, sqlc.ClearCashoutParams{ID: id, AgentID: &agent.ID}); err != nil {
		return Cashout{}, err
	}
	return s.get(ctx, id)
}

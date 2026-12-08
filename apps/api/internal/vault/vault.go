// Package vault keeps the team's hidden notes behind a PIN (docs/api/vault-v1.md).
//
// The PIN is stored as a PBKDF2 fingerprint (auth.Fingerprint). A right PIN gives a token that
// lives in memory for TokenTTL and belongs to the session that unlocked it; wrong PINs are
// counted per agent. The notes themselves are plain rows: the PIN hides them in the app, it
// does not encrypt them.
package vault

import (
	"context"
	"crypto/subtle"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/auth"
	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
)

// Limits from the contract.
const (
	MinPinDigits   = 4
	MaxPinDigits   = 12
	MaxTitleRunes  = 100
	MaxBodyRunes   = 10_000
	MaxNotes       = 500
	TokenTTL       = 15 * time.Minute
	MaxWrongPins   = 5
	WrongPinWindow = 15 * time.Minute
)

// fingerprintName is the "email" half of auth.Fingerprint: the PIN has no user of its own.
const fingerprintName = "vault"

// Error codes of this contract.
const (
	CodeLocked   = "vault_locked"
	CodeWrongPin = "vault_pin"
)

var (
	// ErrLocked: no token, an expired one, or another session's.
	ErrLocked = httpx.Errorf(http.StatusForbidden, CodeLocked, "The vault is locked.")
	errWrong  = httpx.Errorf(http.StatusForbidden, CodeWrongPin, "Wrong PIN.")
	errNoPin  = httpx.Errorf(http.StatusConflict, httpx.CodeConflict, "The vault has no PIN yet.")
)

// Status is the contract type VaultStatus.
type Status struct {
	PinSet bool `json:"pinSet"`
}

// Unlock is the contract type VaultUnlock.
type Unlock struct {
	Token     string    `json:"token"`
	ExpiresAt time.Time `json:"expiresAt"`
}

// Note is the contract type VaultNote.
type Note struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
	UpdatedBy *Person   `json:"updatedBy"`
}

// Person names the agent who last changed a note.
type Person struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// NoteInput is the body of the create and update endpoints.
type NoteInput struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

type token struct {
	sessionID string
	expires   time.Time
}

type strikes struct {
	count int
	reset time.Time
}

// Service checks PINs, hands out tokens and keeps the notes.
type Service struct {
	pool *pgxpool.Pool
	log  *slog.Logger
	now  func() time.Time

	mu     sync.Mutex
	tokens map[string]token   // key: string(auth.HashToken(token))
	wrong  map[string]strikes // key: agent id
}

// NewService creates a vault service.
func NewService(pool *pgxpool.Pool, log *slog.Logger) *Service {
	return &Service{pool: pool, log: log, now: time.Now,
		tokens: map[string]token{}, wrong: map[string]strikes{}}
}

// Status reports whether a PIN is set.
func (s *Service) Status(ctx context.Context) (Status, error) {
	_, err := sqlc.New(s.pool).GetVaultPin(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return Status{}, nil
	}
	return Status{PinSet: err == nil}, err
}

// ValidPin reports whether pin has the contract's format: 4 to 12 ASCII digits.
func ValidPin(pin string) bool {
	if len(pin) < MinPinDigits || len(pin) > MaxPinDigits {
		return false
	}
	for _, c := range pin {
		if c < '0' || c > '9' {
			return false
		}
	}
	return true
}

// SetPin sets the first PIN, or changes it when currentPin is right. Every other token ends;
// the caller gets a new one.
func (s *Service) SetPin(ctx context.Context, agentID, sessionID, pin, currentPin string) (Unlock, error) {
	if !ValidPin(pin) {
		return Unlock{}, httpx.Validation("The PIN must be %d to %d digits.", MinPinDigits, MaxPinDigits)
	}
	q := sqlc.New(s.pool)
	stored, err := q.GetVaultPin(ctx)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		n, err := q.InsertVaultPin(ctx, sqlc.InsertVaultPinParams{PinHash: auth.Fingerprint(fingerprintName, pin), UpdatedBy: &agentID})
		if err != nil {
			return Unlock{}, err
		}
		if n == 0 { // another agent set it a moment ago
			return Unlock{}, httpx.Errorf(http.StatusConflict, httpx.CodeConflict, "The vault already has a PIN.")
		}
	case err != nil:
		return Unlock{}, err
	default:
		if err := s.check(agentID, stored, currentPin); err != nil {
			return Unlock{}, err
		}
		if err := q.SetVaultPin(ctx, sqlc.SetVaultPinParams{PinHash: auth.Fingerprint(fingerprintName, pin), UpdatedBy: &agentID}); err != nil {
			return Unlock{}, err
		}
	}
	s.mu.Lock()
	clear(s.tokens)
	s.mu.Unlock()
	s.log.Info("vault pin set", "agent", agentID)
	return s.issue(sessionID), nil
}

// Unlock checks the PIN and returns a token for this session.
func (s *Service) Unlock(ctx context.Context, agentID, sessionID, pin string) (Unlock, error) {
	stored, err := sqlc.New(s.pool).GetVaultPin(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return Unlock{}, errNoPin
	}
	if err != nil {
		return Unlock{}, err
	}
	if err := s.check(agentID, stored, pin); err != nil {
		return Unlock{}, err
	}
	return s.issue(sessionID), nil
}

// check compares pin with the stored fingerprint, counting wrong ones per agent.
func (s *Service) check(agentID, stored, pin string) error {
	now := s.now()
	s.mu.Lock()
	st := s.wrong[agentID]
	if now.After(st.reset) {
		st = strikes{}
	}
	if st.count >= MaxWrongPins {
		s.mu.Unlock()
		return &RetryError{After: st.reset.Sub(now)}
	}
	s.mu.Unlock()

	// A malformed PIN can't match; still count it, so guessing formats costs the same.
	ok := ValidPin(pin) && auth.FingerprintMatches(stored, fingerprintName, pin)

	s.mu.Lock()
	defer s.mu.Unlock()
	if ok {
		delete(s.wrong, agentID)
		return nil
	}
	st = s.wrong[agentID]
	if now.After(st.reset) {
		st = strikes{reset: now.Add(WrongPinWindow)}
	}
	st.count++
	s.wrong[agentID] = st
	s.log.Warn("vault wrong pin", "agent", agentID, "count", st.count)
	return errWrong
}

// RetryError is the 429 after too many wrong PINs.
type RetryError struct{ After time.Duration }

func (e *RetryError) Error() string { return "too many wrong PINs" }

// HTTP is the error to send (with a Retry-After header of After).
func (e *RetryError) HTTP() *httpx.Error {
	return httpx.Errorf(http.StatusTooManyRequests, httpx.CodeRateLimited, "Too many wrong PINs. Try again later.")
}

func (s *Service) issue(sessionID string) Unlock {
	t := auth.RandomToken(32)
	now := s.now()
	exp := now.Add(TokenTTL)
	s.mu.Lock()
	for k, v := range s.tokens {
		if now.After(v.expires) {
			delete(s.tokens, k)
		}
	}
	s.tokens[string(auth.HashToken(t))] = token{sessionID: sessionID, expires: exp}
	s.mu.Unlock()
	return Unlock{Token: t, ExpiresAt: exp.UTC()}
}

// Check returns ErrLocked unless t is a live token of this session.
func (s *Service) Check(sessionID, t string) error {
	if t == "" {
		return ErrLocked
	}
	key := string(auth.HashToken(t))
	s.mu.Lock()
	defer s.mu.Unlock()
	v, ok := s.tokens[key]
	if !ok || subtle.ConstantTimeCompare([]byte(v.sessionID), []byte(sessionID)) != 1 {
		return ErrLocked
	}
	if s.now().After(v.expires) {
		delete(s.tokens, key)
		return ErrLocked
	}
	return nil
}

// Lock ends a token of this session; anything else is ignored.
func (s *Service) Lock(sessionID, t string) {
	if s.Check(sessionID, t) != nil {
		return
	}
	s.mu.Lock()
	delete(s.tokens, string(auth.HashToken(t)))
	s.mu.Unlock()
}

func (in NoteInput) validate() (NoteInput, error) {
	in.Title = strings.TrimSpace(in.Title)
	n := utf8.RuneCountInString(in.Title)
	if n == 0 || n > MaxTitleRunes || !utf8.ValidString(in.Title) || strings.ContainsFunc(in.Title, unicode.IsControl) {
		return in, httpx.Validation("Title must be 1 to %d characters on one line.", MaxTitleRunes)
	}
	in.Body = strings.TrimSpace(in.Body)
	if !utf8.ValidString(in.Body) || utf8.RuneCountInString(in.Body) > MaxBodyRunes {
		return in, httpx.Validation("The note must be at most %d characters.", MaxBodyRunes)
	}
	if strings.ContainsFunc(in.Body, func(r rune) bool { return unicode.IsControl(r) && r != '\n' && r != '\t' }) {
		return in, httpx.Validation("The note contains characters that can't be saved.")
	}
	return in, nil
}

// Notes lists every note, last changed first.
func (s *Service) Notes(ctx context.Context) ([]Note, error) {
	rows, err := sqlc.New(s.pool).ListVaultNotes(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Note, 0, len(rows))
	for _, r := range rows {
		n := Note{ID: r.ID, Title: r.Title, Body: r.Body, CreatedAt: r.CreatedAt.UTC(), UpdatedAt: r.UpdatedAt.UTC()}
		if r.UpdatedBy != nil && r.UpdatedByName != nil {
			n.UpdatedBy = &Person{ID: *r.UpdatedBy, Name: *r.UpdatedByName}
		}
		out = append(out, n)
	}
	return out, nil
}

// Create adds a note.
func (s *Service) Create(ctx context.Context, agent Person, in NoteInput) (Note, error) {
	in, err := in.validate()
	if err != nil {
		return Note{}, err
	}
	var out Note
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		// Serialize creates so the cap holds under concurrent requests.
		if _, err := tx.Exec(ctx, "LOCK TABLE vault_notes IN SHARE ROW EXCLUSIVE MODE"); err != nil {
			return err
		}
		q := sqlc.New(tx)
		n, err := q.CountVaultNotes(ctx)
		if err != nil {
			return err
		}
		if int(n) >= MaxNotes {
			return httpx.Errorf(http.StatusConflict, httpx.CodeConflict, "The vault holds at most %d notes. Delete one first.", MaxNotes)
		}
		r, err := q.InsertVaultNote(ctx, sqlc.InsertVaultNoteParams{Title: in.Title, Body: in.Body, AgentID: &agent.ID})
		if err != nil {
			return err
		}
		out = Note{ID: r.ID, Title: in.Title, Body: in.Body, CreatedAt: r.CreatedAt.UTC(), UpdatedAt: r.UpdatedAt.UTC(), UpdatedBy: &agent}
		return nil
	})
	return out, err
}

// Update replaces a note's title and text.
func (s *Service) Update(ctx context.Context, agent Person, id string, in NoteInput) (Note, error) {
	if !httpx.IsUUID(id) {
		return Note{}, httpx.ErrNotFound
	}
	in, err := in.validate()
	if err != nil {
		return Note{}, err
	}
	r, err := sqlc.New(s.pool).UpdateVaultNote(ctx, sqlc.UpdateVaultNoteParams{
		ID: strings.ToLower(id), Title: in.Title, Body: in.Body, AgentID: &agent.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		return Note{}, httpx.ErrNotFound
	}
	if err != nil {
		return Note{}, err
	}
	return Note{ID: r.ID, Title: in.Title, Body: in.Body, CreatedAt: r.CreatedAt.UTC(), UpdatedAt: r.UpdatedAt.UTC(), UpdatedBy: &agent}, nil
}

// Delete removes a note.
func (s *Service) Delete(ctx context.Context, id string) error {
	if !httpx.IsUUID(id) {
		return httpx.ErrNotFound
	}
	n, err := sqlc.New(s.pool).DeleteVaultNote(ctx, strings.ToLower(id))
	if err != nil {
		return err
	}
	if n == 0 {
		return httpx.ErrNotFound
	}
	return nil
}

// SetClock replaces the clock (tests).
func (s *Service) SetClock(now func() time.Time) {
	s.mu.Lock()
	s.now = now
	s.mu.Unlock()
}

// Package livewins keeps the wins agents post for the website's banner
// (docs/api/live-wins-v1.md).
package livewins

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
	"lqz/api/internal/users"
)

// Limits from the contract.
const (
	MaxPlayerRunes = 40
	MaxGameRunes   = 60
	MaxAmountRunes = 30
	PublicLimit    = 20
	AgentLimit     = 100
)

// Win is one win as customers see it. AvatarURL is the linked customer's picture, sent only
// to signed-in callers.
type Win struct {
	ID        string    `json:"id"`
	Player    string    `json:"player"`
	Game      string    `json:"game"`
	Amount    string    `json:"amount"`
	CreatedAt time.Time `json:"createdAt"`
	AvatarURL *string   `json:"avatarUrl"`
}

// AgentWin adds who posted it, for agents only.
type AgentWin struct {
	Win
	CreatedBy *Person `json:"createdBy"`
}

// Person names the agent who added a win.
type Person struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// Input is what an agent sends to add a win.
type Input struct {
	Player string `json:"player"`
	Game   string `json:"game"`
	Amount string `json:"amount"`
	// CustomerID is the customer the agent picked, if any.
	CustomerID *string `json:"customerId"`
}

// Service lists, adds and deletes wins.
type Service struct {
	pool *pgxpool.Pool
	log  *slog.Logger
}

// NewService creates a live wins service.
func NewService(pool *pgxpool.Pool, log *slog.Logger) *Service {
	return &Service{pool: pool, log: log}
}

// Public returns whether the banner is on and, if so, the newest wins; pictures only for
// signed-in callers.
func (s *Service) Public(ctx context.Context, signedIn bool) (bool, []Win, error) {
	q := sqlc.New(s.pool)
	on, err := q.LiveWinsBannerEnabled(ctx)
	if err != nil || !on {
		return false, []Win{}, err
	}
	rows, err := q.ListLiveWins(ctx, PublicLimit)
	if err != nil {
		return false, nil, err
	}
	out := make([]Win, 0, len(rows))
	for _, r := range rows {
		w := toAgentWin(r).Win
		if !signedIn {
			w.AvatarURL = nil
		}
		out = append(out, w)
	}
	return true, out, nil
}

// List returns the newest wins for agents.
func (s *Service) List(ctx context.Context) ([]AgentWin, error) {
	rows, err := sqlc.New(s.pool).ListLiveWins(ctx, AgentLimit)
	if err != nil {
		return nil, err
	}
	out := make([]AgentWin, 0, len(rows))
	for _, r := range rows {
		out = append(out, toAgentWin(r))
	}
	return out, nil
}

// Create validates and stores a win.
func (s *Service) Create(ctx context.Context, by users.User, in Input) (AgentWin, error) {
	player, err := clean("player", in.Player, MaxPlayerRunes)
	if err != nil {
		return AgentWin{}, err
	}
	game, err := clean("game", in.Game, MaxGameRunes)
	if err != nil {
		return AgentWin{}, err
	}
	amount, err := clean("amount", in.Amount, MaxAmountRunes)
	if err != nil {
		return AgentWin{}, err
	}
	q := sqlc.New(s.pool)
	var avatar *string
	if in.CustomerID != nil {
		notCustomer := httpx.Validation("This customer no longer exists.")
		if !httpx.IsUUID(*in.CustomerID) {
			return AgentWin{}, notCustomer
		}
		avatar, err = q.GetLiveWinCustomer(ctx, *in.CustomerID)
		if errors.Is(err, pgx.ErrNoRows) {
			return AgentWin{}, notCustomer
		}
		if err != nil {
			return AgentWin{}, err
		}
	}
	r, err := q.CreateLiveWin(ctx, sqlc.CreateLiveWinParams{
		Player: player, Game: game, Amount: amount, CreatedBy: &by.ID, CustomerID: in.CustomerID,
	})
	if err != nil {
		return AgentWin{}, err
	}
	s.log.Info("live win added", "agent", by.ID, "win", r.ID)
	return AgentWin{
		Win: Win{ID: r.ID, Player: player, Game: game, Amount: amount, CreatedAt: r.CreatedAt.UTC(),
			AvatarURL: avatar},
		CreatedBy: &Person{ID: by.ID, Name: by.Name},
	}, nil
}

// Delete removes a win; 404 if unknown.
func (s *Service) Delete(ctx context.Context, by users.User, id string) error {
	if !httpx.IsUUID(id) {
		return httpx.ErrNotFound
	}
	n, err := sqlc.New(s.pool).DeleteLiveWin(ctx, strings.ToLower(id))
	if err != nil {
		return err
	}
	if n == 0 {
		return httpx.ErrNotFound
	}
	s.log.Info("live win deleted", "agent", by.ID, "win", id)
	return nil
}

// clean collapses whitespace (line breaks included) to single spaces and checks the length.
func clean(field, v string, max int) (string, error) {
	if !utf8.ValidString(v) {
		return "", httpx.Validation("%s must be text.", field)
	}
	v = strings.Join(strings.FieldsFunc(v, unicode.IsSpace), " ")
	for _, r := range v {
		if unicode.IsControl(r) {
			return "", httpx.Validation("%s must be text.", field)
		}
	}
	if n := utf8.RuneCountInString(v); n < 1 || n > max {
		return "", httpx.Validation("%s must be 1 to %d characters.", field, max)
	}
	return v, nil
}

func toAgentWin(r sqlc.ListLiveWinsRow) AgentWin {
	w := AgentWin{Win: Win{ID: r.ID, Player: r.Player, Game: r.Game, Amount: r.Amount, CreatedAt: r.CreatedAt.UTC(),
		AvatarURL: r.CustomerAvatarUrl}}
	if r.CreatedBy != nil && r.CreatedByName != nil {
		w.CreatedBy = &Person{ID: *r.CreatedBy, Name: *r.CreatedByName}
	}
	return w
}

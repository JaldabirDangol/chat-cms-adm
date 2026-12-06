// Package users manages user identities (customers and agents).
package users

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/httpx"
)

// Roles.
const (
	RoleCustomer = "customer"
	RoleAgent    = "agent"
)

// User is the API representation of a user (contract type User).
type User struct {
	ID        string  `json:"id"`
	Email     string  `json:"email"`
	Name      string  `json:"name"`
	AvatarURL *string `json:"avatarUrl"`
	Role      string  `json:"role"`
	// CustomAvatar is true when AvatarURL is an uploaded picture (docs/api/profile-v1.md).
	CustomAvatar bool `json:"customAvatar"`
}

// FromRow converts a database row.
func FromRow(u sqlc.User) User {
	return User{ID: u.ID, Email: u.Email, Name: u.Name, AvatarURL: u.AvatarUrl, Role: u.Role,
		CustomAvatar: u.AvatarFileID != nil}
}

// IsAgent reports whether the user has the agent role.
func (u User) IsAgent() bool { return u.Role == RoleAgent }

// Service creates and updates users. Roles are re-evaluated from the agent allowlist on
// every login.
type Service struct {
	pool        *pgxpool.Pool
	agentEmails []string
}

// NewService creates a service. agentEmails must be lowercased.
func NewService(pool *pgxpool.Pool, agentEmails []string) *Service {
	return &Service{pool: pool, agentEmails: agentEmails}
}

// RoleFor returns the role an email gets at login.
func (s *Service) RoleFor(email string) string {
	if slices.Contains(s.agentEmails, strings.ToLower(email)) {
		return RoleAgent
	}
	return RoleCustomer
}

const maxNameLen = 100

// NormalizeEmail validates and lowercases an email address.
func NormalizeEmail(raw string) (string, error) {
	email := strings.ToLower(strings.TrimSpace(raw))
	if email == "" || len(email) > 254 {
		return "", httpx.Validation("Enter a valid email address.")
	}
	addr, err := mail.ParseAddress(email)
	if err != nil || addr.Address != email || !strings.Contains(email[strings.LastIndexByte(email, '@'):], ".") {
		return "", httpx.Validation("Enter a valid email address.")
	}
	return email, nil
}

// cleanName trims a display name, falls back to the email's local part, and caps its length.
func cleanName(name, email string) string {
	name = strings.Join(strings.Fields(name), " ")
	if name == "" {
		name, _, _ = strings.Cut(email, "@")
	}
	if utf8.RuneCountInString(name) > maxNameLen {
		name = string([]rune(name)[:maxNameLen])
	}
	return name
}

// DevLogin creates or refreshes a user by email (development only; the caller gates it).
func (s *Service) DevLogin(ctx context.Context, rawEmail, name string) (User, error) {
	email, err := NormalizeEmail(rawEmail)
	if err != nil {
		return User{}, err
	}
	if utf8.RuneCountInString(strings.TrimSpace(name)) > maxNameLen {
		return User{}, httpx.Validation("Name must be at most %d characters.", maxNameLen)
	}
	return s.upsertByEmail(ctx, email, name)
}

// PasswordLogin creates or refreshes the user for an email whose password the caller has
// already verified. The display name defaults to the email's local part.
func (s *Service) PasswordLogin(ctx context.Context, rawEmail string) (User, error) {
	email, err := NormalizeEmail(rawEmail)
	if err != nil {
		return User{}, err
	}
	return s.upsertByEmail(ctx, email, "")
}

func (s *Service) upsertByEmail(ctx context.Context, email, name string) (User, error) {
	row, err := sqlc.New(s.pool).UpsertUserByEmail(ctx, sqlc.UpsertUserByEmailParams{
		Email: email, Name: cleanName(name, email), Role: s.RoleFor(email)})
	if err != nil {
		return User{}, err
	}
	return FromRow(row), nil
}

// GoogleProfile is the identity asserted by a validated Google ID token.
type GoogleProfile struct {
	Sub     string
	Email   string
	Name    string
	Picture string
}

// UpsertGoogle finds the user by Google subject (updating profile and role), links an
// existing email-only user, or creates a new one.
func (s *Service) UpsertGoogle(ctx context.Context, p GoogleProfile) (User, error) {
	email, err := NormalizeEmail(p.Email)
	if err != nil {
		return User{}, err
	}
	name := cleanName(p.Name, email)
	var avatar *string
	if strings.HasPrefix(p.Picture, "https://") && len(p.Picture) <= 2048 {
		avatar = &p.Picture
	}
	role := s.RoleFor(email)
	var out sqlc.User
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		row, err := q.UpdateUserByGoogleSub(ctx, sqlc.UpdateUserByGoogleSubParams{
			GoogleSub: &p.Sub, Email: email, Name: name, GoogleAvatarUrl: avatar, Role: role})
		if err == nil {
			out = row
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		row, err = q.LinkGoogleSubByEmail(ctx, sqlc.LinkGoogleSubByEmailParams{
			Email: email, GoogleSub: &p.Sub, Name: name, GoogleAvatarUrl: avatar, Role: role})
		if err == nil {
			out = row
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		row, err = q.InsertGoogleUser(ctx, sqlc.InsertGoogleUserParams{
			GoogleSub: &p.Sub, Email: email, Name: name, AvatarUrl: avatar, Role: role})
		if err != nil {
			return fmt.Errorf("insert google user: %w", err)
		}
		out = row
		return nil
	})
	if err != nil {
		return User{}, err
	}
	return FromRow(out), nil
}

// AgentSummary is the contract type AgentSummary.
type AgentSummary struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	AvatarURL *string `json:"avatarUrl"`
	Email     string  `json:"email"`
	Online    bool    `json:"online"`
}

// Agents lists users with the agent role (they have signed in at least once); online reports
// live status.
func (s *Service) Agents(ctx context.Context, online func(id string) bool) ([]AgentSummary, error) {
	rows, err := sqlc.New(s.pool).ListAgents(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]AgentSummary, 0, len(rows))
	for _, r := range rows {
		out = append(out, AgentSummary{ID: r.ID, Name: r.Name, AvatarURL: r.AvatarUrl, Email: r.Email, Online: online(r.ID)})
	}
	return out, nil
}

// CustomerSummary is a customer in the agents' customer picker.
type CustomerSummary struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Email     string  `json:"email"`
	AvatarURL *string `json:"avatarUrl"`
}

// Customer search limits.
const (
	maxSearchRunes     = 100
	DefaultSearchLimit = 20
	MaxSearchLimit     = 50
)

var searchEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// SearchCustomers lists customers whose name or email contains q (case-insensitive), by
// name; with an empty q, the newest customers.
func (s *Service) SearchCustomers(ctx context.Context, q string, limit int) ([]CustomerSummary, error) {
	if limit == 0 {
		limit = DefaultSearchLimit
	}
	if limit < 1 || limit > MaxSearchLimit {
		return nil, httpx.Validation("limit must be between 1 and %d.", MaxSearchLimit)
	}
	var pattern *string
	if q = strings.TrimSpace(q); q != "" {
		if !utf8.ValidString(q) || utf8.RuneCountInString(q) > maxSearchRunes || strings.ContainsRune(q, 0) {
			return nil, httpx.Validation("q must be at most %d characters of text.", maxSearchRunes)
		}
		p := "%" + searchEscaper.Replace(q) + "%"
		pattern = &p
	}
	rows, err := sqlc.New(s.pool).SearchCustomers(ctx, sqlc.SearchCustomersParams{Pattern: pattern, RowLimit: int32(limit)})
	if err != nil {
		return nil, err
	}
	out := make([]CustomerSummary, 0, len(rows))
	for _, r := range rows {
		out = append(out, CustomerSummary{ID: r.ID, Name: r.Name, Email: r.Email, AvatarURL: r.AvatarUrl})
	}
	return out, nil
}

// Get returns the user with id.
func (s *Service) Get(ctx context.Context, id string) (User, error) {
	row, err := sqlc.New(s.pool).GetUser(ctx, id)
	if err != nil {
		return User{}, err
	}
	return FromRow(row), nil
}

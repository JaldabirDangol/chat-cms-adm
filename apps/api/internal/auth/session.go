// Package auth implements sessions, Google OpenID Connect sign-in, CSRF origin checks,
// redirect sanitising and rate limiting.
package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/users"
)

// CookieName is the session cookie (contract: lqz_session).
const CookieName = "lqz_session"

// ErrNoSession is returned for missing, expired or revoked sessions.
var ErrNoSession = errors.New("no valid session")

// Session is an authenticated session with its user.
type Session struct {
	ID   string
	User users.User
}

// Sessions stores sessions. The cookie carries a random token; the database stores only its
// SHA-256, so a leaked database cannot be replayed as cookies. Lifetime is absolute (TTL).
type Sessions struct {
	pool *pgxpool.Pool
	ttl  time.Duration
}

// NewSessions creates a session store.
func NewSessions(pool *pgxpool.Pool, ttl time.Duration) *Sessions {
	return &Sessions{pool: pool, ttl: ttl}
}

// TTL is the absolute session lifetime.
func (s *Sessions) TTL() time.Duration { return s.ttl }

// RandomToken returns a URL-safe random string with n bytes of entropy.
func RandomToken(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

// HashToken returns the stored form of a secret token.
func HashToken(token string) []byte {
	h := sha256.Sum256([]byte(token))
	return h[:]
}

// Create starts a session and returns the cookie token. Expired sessions are pruned here,
// which avoids a background cleanup worker.
func (s *Sessions) Create(ctx context.Context, userID string) (string, error) {
	q := sqlc.New(s.pool)
	if err := q.DeleteExpiredSessions(ctx); err != nil {
		return "", err
	}
	token := RandomToken(32)
	if _, err := q.CreateSession(ctx, sqlc.CreateSessionParams{
		UserID: userID, TokenHash: HashToken(token), ExpiresAt: time.Now().Add(s.ttl)}); err != nil {
		return "", err
	}
	return token, nil
}

// Lookup validates a cookie token and records activity (at most once a minute).
func (s *Sessions) Lookup(ctx context.Context, token string) (*Session, error) {
	if token == "" || len(token) > 128 {
		return nil, ErrNoSession
	}
	q := sqlc.New(s.pool)
	row, err := q.GetSessionUser(ctx, HashToken(token))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNoSession
	}
	if err != nil {
		return nil, err
	}
	if time.Since(row.LastSeenAt) > time.Minute {
		if err := q.TouchSession(ctx, row.SessionID); err != nil {
			return nil, err
		}
	}
	return &Session{ID: row.SessionID, User: users.FromRow(row.User)}, nil
}

// Revoke ends the session of token and returns its ID ("" if it was not active).
func (s *Sessions) Revoke(ctx context.Context, token string) (string, error) {
	if token == "" || len(token) > 128 {
		return "", nil
	}
	id, err := sqlc.New(s.pool).RevokeSession(ctx, HashToken(token))
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return id, err
}

type sessionKey struct{}

// WithSession stores the session in the context.
func WithSession(ctx context.Context, s *Session) context.Context {
	return context.WithValue(ctx, sessionKey{}, s)
}

// FromContext returns the request's session, or nil.
func FromContext(ctx context.Context) *Session {
	s, _ := ctx.Value(sessionKey{}).(*Session)
	return s
}

// Package auth implements sessions, Google OpenID Connect sign-in, CSRF origin checks,
// redirect sanitising and rate limiting.
package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/db/sqlc"
	"lqz/api/internal/users"
)

// CookieName is the session cookie (contract: lqz_session).
const CookieName = "lqz_session"

// ErrNoSession is returned for missing, expired or revoked sessions.
var ErrNoSession = errors.New("no valid session")

// Session clients (sessions.client).
const (
	ClientWeb    = "web"    // cookie; absolute lifetime
	ClientMobile = "mobile" // bearer header; sliding lifetime
)

// MaxDeviceName is the longest stored device label (runes).
const MaxDeviceName = 100

// Session is an authenticated session with its user.
type Session struct {
	ID        string
	User      users.User
	Client    string
	ExpiresAt time.Time
}

// Sessions stores sessions. The cookie (or an app's bearer header) carries a random token; the
// database stores only its SHA-256, so a leaked database cannot be replayed as credentials.
// Web sessions have an absolute lifetime (TTL); mobile sessions slide: each use renews them
// for another TTL.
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

// Create starts a web (cookie) session and returns its token.
func (s *Sessions) Create(ctx context.Context, userID string) (string, error) {
	return s.create(ctx, userID, ClientWeb, nil)
}

// CreateMobile starts a sliding app session (sent as a bearer header) and returns its token.
// deviceName labels the phone (trimmed, cut to MaxDeviceName; empty = none).
func (s *Sessions) CreateMobile(ctx context.Context, userID, deviceName string) (string, error) {
	var name *string
	if d := cleanDeviceName(deviceName); d != "" {
		name = &d
	}
	return s.create(ctx, userID, ClientMobile, name)
}

// create inserts a session. Expired sessions are pruned here, which avoids a background
// cleanup worker.
func (s *Sessions) create(ctx context.Context, userID, client string, deviceName *string) (string, error) {
	q := sqlc.New(s.pool)
	if err := q.DeleteExpiredSessions(ctx); err != nil {
		return "", err
	}
	token := RandomToken(32)
	if _, err := q.CreateSession(ctx, sqlc.CreateSessionParams{
		UserID: userID, TokenHash: HashToken(token), ExpiresAt: time.Now().Add(s.ttl),
		Client: client, DeviceName: deviceName}); err != nil {
		return "", err
	}
	return token, nil
}

// cleanDeviceName trims a device label, drops control characters and cuts it to
// MaxDeviceName runes.
func cleanDeviceName(name string) string {
	name = strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return -1
		}
		return r
	}, name)
	name = strings.TrimSpace(name)
	if utf8.RuneCountInString(name) > MaxDeviceName {
		name = strings.TrimSpace(string([]rune(name)[:MaxDeviceName]))
	}
	return name
}

// Lookup validates a session token and records activity (at most once a minute), which also
// renews a mobile session.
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
	expires := row.ExpiresAt
	if time.Since(row.LastSeenAt) > time.Minute {
		if expires, err = q.TouchSession(ctx, sqlc.TouchSessionParams{
			ID: row.SessionID, SlideUntil: time.Now().Add(s.ttl)}); err != nil {
			return nil, err
		}
	}
	return &Session{ID: row.SessionID, User: users.FromRow(row.User), Client: row.Client, ExpiresAt: expires}, nil
}

// ExpiresAt returns when the active session id ends, or ErrNoSession if it already ended
// (expired or revoked). Used to close sockets when their session ends.
func (s *Sessions) ExpiresAt(ctx context.Context, id string) (time.Time, error) {
	t, err := sqlc.New(s.pool).GetActiveSessionExpiry(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return time.Time{}, ErrNoSession
	}
	return t, err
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

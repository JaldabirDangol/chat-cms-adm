package auth

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"lqz/api/internal/db/sqlc"
)

// Mobile sign-in handoff (docs/api/chat-v1.md, docs/phases/09-mobile-plan.md §5.2).
//
// The customer app makes a PKCE pair and starts the normal Google flow with ?app=mobile and
// the challenge. The callback does not set a cookie: it stores a single-use code bound to the
// challenge and sends the browser to MobileCallbackURL?code=…. The app exchanges code +
// verifier for a session token. A stolen code is useless without the verifier, and the token
// never appears in a URL.

// MobileCallbackURL is where the auth session returns to the customer app (its "lqzone" scheme).
const MobileCallbackURL = "lqzone://auth"

// HandoffTTL bounds the time between the callback and the app's exchange.
const HandoffTTL = 60 * time.Second

// ErrHandoff is returned for an unknown, used or expired code, or a verifier that does not match.
var ErrHandoff = errors.New("invalid sign-in handoff")

// ValidChallenge reports whether c looks like an S256 PKCE challenge: base64url (no padding)
// of a SHA-256, so exactly 43 characters.
func ValidChallenge(c string) bool {
	if len(c) != 43 {
		return false
	}
	b, err := base64.RawURLEncoding.DecodeString(c)
	return err == nil && len(b) == sha256.Size
}

// ValidVerifier reports whether v is a PKCE code verifier (RFC 7636 §4.1: 43–128 characters of
// A–Z a–z 0–9 - . _ ~).
func ValidVerifier(v string) bool {
	if len(v) < 43 || len(v) > 128 {
		return false
	}
	for _, c := range []byte(v) {
		switch {
		case c >= 'A' && c <= 'Z', c >= 'a' && c <= 'z', c >= '0' && c <= '9',
			c == '-', c == '.', c == '_', c == '~':
		default:
			return false
		}
	}
	return true
}

// S256 returns the PKCE S256 challenge of verifier.
func S256(verifier string) string {
	h := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(h[:])
}

// Handoffs stores sign-in handoff codes (hashed).
type Handoffs struct {
	pool *pgxpool.Pool
	Now  func() time.Time // for tests
}

// NewHandoffs creates the handoff store.
func NewHandoffs(pool *pgxpool.Pool) *Handoffs { return &Handoffs{pool: pool, Now: time.Now} }

// Create stores a code for userID bound to challenge and returns it. Expired codes are
// pruned here.
func (h *Handoffs) Create(ctx context.Context, userID, challenge string) (string, error) {
	if !ValidChallenge(challenge) {
		return "", errors.New("invalid challenge")
	}
	q := sqlc.New(h.pool)
	if err := q.DeleteExpiredHandoffs(ctx); err != nil {
		return "", err
	}
	code := RandomToken(32)
	if err := q.CreateHandoff(ctx, sqlc.CreateHandoffParams{CodeHash: HashToken(code), UserID: userID,
		Challenge: challenge, ExpiresAt: h.Now().Add(HandoffTTL)}); err != nil {
		return "", err
	}
	return code, nil
}

// Take uses up code and returns its user if verifier matches its challenge and it has not
// expired. The code is gone after the first call, whatever the outcome.
func (h *Handoffs) Take(ctx context.Context, code, verifier string) (string, error) {
	if code == "" || len(code) > 128 {
		return "", ErrHandoff
	}
	row, err := sqlc.New(h.pool).TakeHandoff(ctx, HashToken(code))
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrHandoff
	}
	if err != nil {
		return "", err
	}
	if !h.Now().Before(row.ExpiresAt) {
		return "", ErrHandoff
	}
	if subtle.ConstantTimeCompare([]byte(S256(verifier)), []byte(row.Challenge)) != 1 {
		return "", ErrHandoff
	}
	return row.UserID, nil
}

package auth

import (
	"context"
	"crypto/pbkdf2"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"lqz/api/internal/db/sqlc"
)

// Signed-in devices and the agent-login fingerprint (docs/api/profile-v1.md).

// DeviceSession is one active session as listed to its user.
type DeviceSession struct {
	ID         string    `json:"id"`
	Client     string    `json:"client"`
	DeviceName *string   `json:"deviceName"`
	CreatedAt  time.Time `json:"createdAt"`
	LastSeenAt time.Time `json:"lastSeenAt"`
	ExpiresAt  time.Time `json:"expiresAt"`
	Current    bool      `json:"current"`
}

// List returns userID's active sessions, most recently used first; currentID is marked.
func (s *Sessions) List(ctx context.Context, userID, currentID string) ([]DeviceSession, error) {
	rows, err := sqlc.New(s.pool).ListActiveSessions(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]DeviceSession, 0, len(rows))
	for _, r := range rows {
		out = append(out, DeviceSession{ID: r.ID, Client: r.Client, DeviceName: r.DeviceName,
			CreatedAt: r.CreatedAt, LastSeenAt: r.LastSeenAt, ExpiresAt: r.ExpiresAt, Current: r.ID == currentID})
	}
	return out, nil
}

// RevokeOwn revokes session id if it is one of userID's active sessions; ErrNoSession otherwise.
func (s *Sessions) RevokeOwn(ctx context.Context, userID, id string) error {
	_, err := sqlc.New(s.pool).RevokeUserSession(ctx, sqlc.RevokeUserSessionParams{ID: id, UserID: userID})
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNoSession
	}
	return err
}

// FingerprintIterations is the PBKDF2 cost of the stored agent-login fingerprint (OWASP 2023
// guidance for PBKDF2-HMAC-SHA256). It runs once per start-up. Tests lower it.
var FingerprintIterations = 600_000

// Fingerprint returns a salted PBKDF2-SHA256 fingerprint of email + password.
func Fingerprint(email, password string) string {
	salt := RandomToken(16)
	return fingerprintWith(email, password, salt, FingerprintIterations)
}

func fingerprintWith(email, password, salt string, iter int) string {
	key, _ := pbkdf2.Key(sha256.New, email+"\x00"+password, []byte(salt), iter, 32)
	return fmt.Sprintf("pbkdf2-sha256$%d$%s$%s", iter, salt, base64.RawURLEncoding.EncodeToString(key))
}

// FingerprintMatches reports whether stored was made from email + password.
func FingerprintMatches(stored, email, password string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 4 || parts[0] != "pbkdf2-sha256" {
		return false
	}
	iter, err := strconv.Atoi(parts[1])
	if err != nil || iter < 1 || iter > 10_000_000 {
		return false
	}
	want := fingerprintWith(email, password, parts[2], iter)
	return subtle.ConstantTimeCompare([]byte(want), []byte(stored)) == 1
}

// SyncAgentLogin compares the configured agent login (email "" = password login off) with the
// stored fingerprint. If it changed, or the login was turned off, every session of the
// previously stored email is revoked and their IDs are returned (to close their sockets).
// The first run only stores the fingerprint.
func (s *Sessions) SyncAgentLogin(ctx context.Context, email, password string) ([]string, error) {
	q := sqlc.New(s.pool)
	stored, err := q.GetAgentLoginFingerprint(ctx)
	first := errors.Is(err, pgx.ErrNoRows)
	if err != nil && !first {
		return nil, err
	}
	switch {
	case email == "" && first:
		return nil, nil
	case !first && stored.Email == email && FingerprintMatches(stored.Fingerprint, email, password):
		return nil, nil
	}
	var revoked []string
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		if !first {
			ids, err := q.RevokeAllSessionsOfEmail(ctx, stored.Email)
			if err != nil {
				return err
			}
			revoked = ids
		}
		if email == "" {
			return q.DeleteAgentLoginFingerprint(ctx)
		}
		return q.SetAgentLoginFingerprint(ctx, sqlc.SetAgentLoginFingerprintParams{
			Email: email, Fingerprint: Fingerprint(email, password)})
	})
	return revoked, err
}

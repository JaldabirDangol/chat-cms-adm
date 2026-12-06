-- name: DeleteExpiredSessions :exec
DELETE FROM sessions WHERE expires_at < now();

-- name: CreateSession :one
INSERT INTO sessions (user_id, token_hash, expires_at, client, device_name)
VALUES ($1, $2, $3, $4, $5)
RETURNING id;

-- name: GetSessionUser :one
SELECT s.id AS session_id, s.last_seen_at, s.expires_at, s.client, sqlc.embed(u)
FROM sessions s JOIN users u ON u.id = s.user_id
WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now();

-- name: TouchSession :one
-- Records activity. Mobile sessions slide: their expiry moves to now + TTL.
UPDATE sessions
SET last_seen_at = now(),
    expires_at = CASE WHEN client = 'mobile' THEN sqlc.arg(slide_until)::timestamptz ELSE expires_at END
WHERE id = sqlc.arg(id)
RETURNING expires_at;

-- name: GetActiveSessionExpiry :one
SELECT expires_at FROM sessions
WHERE id = $1 AND revoked_at IS NULL AND expires_at > now();

-- name: RevokeSession :one
UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL
RETURNING id;

-- name: ListActiveSessions :many
SELECT id, client, device_name, created_at, last_seen_at, expires_at FROM sessions
WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
ORDER BY last_seen_at DESC, created_at DESC;

-- name: RevokeUserSession :one
UPDATE sessions SET revoked_at = now()
WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL AND expires_at > now()
RETURNING id;

-- name: RevokeAllSessionsOfEmail :many
UPDATE sessions SET revoked_at = now()
WHERE revoked_at IS NULL AND user_id = (SELECT id FROM users WHERE email = $1)
RETURNING id;

-- name: GetAgentLoginFingerprint :one
SELECT email, fingerprint FROM agent_login_fingerprint WHERE id;

-- name: SetAgentLoginFingerprint :exec
INSERT INTO agent_login_fingerprint (email, fingerprint) VALUES ($1, $2)
ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, fingerprint = EXCLUDED.fingerprint, updated_at = now();

-- name: DeleteAgentLoginFingerprint :exec
DELETE FROM agent_login_fingerprint;

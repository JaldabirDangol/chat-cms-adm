-- name: DeleteExpiredHandoffs :exec
DELETE FROM auth_handoffs WHERE expires_at < now();

-- name: CreateHandoff :exec
INSERT INTO auth_handoffs (code_hash, user_id, challenge, expires_at) VALUES ($1, $2, $3, $4);

-- name: TakeHandoff :one
-- Single use: the row is gone after the first attempt, right or wrong.
DELETE FROM auth_handoffs WHERE code_hash = $1
RETURNING user_id, challenge, expires_at;

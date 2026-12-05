-- name: GetUser :one
SELECT * FROM users WHERE id = $1;

-- name: UpsertUserByEmail :one
-- Dev login: create or refresh a user identified only by email.
INSERT INTO users (email, name, role) VALUES ($1, $2, $3)
ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, updated_at = now()
RETURNING *;

-- name: UpdateUserByGoogleSub :one
UPDATE users SET email = $2, name = $3, avatar_url = $4, role = $5, updated_at = now()
WHERE google_sub = $1
RETURNING *;

-- name: LinkGoogleSubByEmail :one
-- Attach a Google identity to an existing email-only user (Google has verified the email).
UPDATE users SET google_sub = $2, name = $3, avatar_url = $4, role = $5, updated_at = now()
WHERE email = $1 AND google_sub IS NULL
RETURNING *;

-- name: InsertGoogleUser :one
INSERT INTO users (google_sub, email, name, avatar_url, role) VALUES ($1, $2, $3, $4, $5)
RETURNING *;

-- name: ListAgents :many
SELECT id, email, name, avatar_url FROM users WHERE role = 'agent' ORDER BY lower(name), id;

-- name: GetUser :one
SELECT * FROM users WHERE id = $1;

-- name: UpsertUserByEmail :one
-- Dev login: create or refresh a user identified only by email.
INSERT INTO users (email, name, role) VALUES ($1, $2, $3)
ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, updated_at = now()
RETURNING *;

-- name: UpdateUserByGoogleSub :one
-- An uploaded picture (avatar_file_id) is kept; Google's is always remembered.
UPDATE users SET email = $2, name = $3, google_avatar_url = $4,
       avatar_url = CASE WHEN avatar_file_id IS NULL THEN $4 ELSE avatar_url END,
       role = $5, updated_at = now()
WHERE google_sub = $1
RETURNING *;

-- name: LinkGoogleSubByEmail :one
-- Attach a Google identity to an existing email-only user (Google has verified the email).
UPDATE users SET google_sub = $2, name = $3, google_avatar_url = $4,
       avatar_url = CASE WHEN avatar_file_id IS NULL THEN $4 ELSE avatar_url END,
       role = $5, updated_at = now()
WHERE email = $1 AND google_sub IS NULL
RETURNING *;

-- name: InsertGoogleUser :one
INSERT INTO users (google_sub, email, name, avatar_url, google_avatar_url, role)
VALUES ($1, $2, $3, $4, $4, $5)
RETURNING *;

-- name: ListAgents :many
SELECT id, email, name, avatar_url FROM users WHERE role = 'agent' ORDER BY lower(name), id;

-- name: LockUserAvatar :one
-- The current upload (if any), locked while it is replaced or removed.
SELECT avatar_file_id FROM users WHERE id = $1 FOR UPDATE;

-- name: SetUserAvatarFile :one
-- file_id is cast to uuid in both places: Postgres must deduce one type for it.
UPDATE users SET avatar_file_id = sqlc.arg(file_id)::uuid, avatar_content_type = sqlc.arg(content_type),
       avatar_url = '/api/avatars/' || sqlc.arg(file_id)::uuid::text, updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: ClearUserAvatarFile :one
UPDATE users SET avatar_file_id = NULL, avatar_content_type = NULL,
       avatar_url = google_avatar_url, updated_at = now()
WHERE id = $1
RETURNING *;

-- name: GetAvatarFile :one
SELECT id AS user_id, avatar_content_type FROM users WHERE avatar_file_id = $1;

-- name: SearchCustomers :many
-- Customer picker: name or email contains the pattern; no pattern → newest first.
SELECT id, name, email, avatar_url FROM users
WHERE role = 'customer'
  AND (sqlc.narg(pattern)::text IS NULL OR name ILIKE sqlc.narg(pattern)::text
       OR email ILIKE sqlc.narg(pattern)::text)
ORDER BY CASE WHEN sqlc.narg(pattern)::text IS NULL THEN created_at END DESC,
         lower(name), id
LIMIT sqlc.arg(row_limit);

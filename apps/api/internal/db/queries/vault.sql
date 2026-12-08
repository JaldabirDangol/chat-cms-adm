-- The team's hidden notes behind a PIN (docs/api/vault-v1.md).

-- name: GetVaultPin :one
SELECT pin_hash FROM vault_pin WHERE id;

-- name: SetVaultPin :exec
INSERT INTO vault_pin (id, pin_hash, updated_by) VALUES (true, sqlc.arg(pin_hash), sqlc.arg(updated_by))
ON CONFLICT (id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash, updated_at = now(),
                               updated_by = EXCLUDED.updated_by;

-- name: InsertVaultPin :execrows
-- The first PIN only: a concurrent first set loses instead of overwriting.
INSERT INTO vault_pin (id, pin_hash, updated_by) VALUES (true, sqlc.arg(pin_hash), sqlc.arg(updated_by))
ON CONFLICT (id) DO NOTHING;

-- name: ListVaultNotes :many
SELECT n.id, n.title, n.body, n.created_at, n.updated_at, n.updated_by, u.name AS updated_by_name
FROM vault_notes n
LEFT JOIN users u ON u.id = n.updated_by
ORDER BY n.updated_at DESC, n.id DESC;

-- name: CountVaultNotes :one
SELECT count(*)::int FROM vault_notes;

-- name: InsertVaultNote :one
INSERT INTO vault_notes (title, body, created_by, updated_by)
VALUES (sqlc.arg(title), sqlc.arg(body), sqlc.arg(agent_id), sqlc.arg(agent_id))
RETURNING id, created_at, updated_at;

-- name: UpdateVaultNote :one
UPDATE vault_notes SET title = sqlc.arg(title), body = sqlc.arg(body), updated_at = now(),
       updated_by = sqlc.arg(agent_id)
WHERE id = sqlc.arg(id)
RETURNING id, created_at, updated_at;

-- name: DeleteVaultNote :execrows
DELETE FROM vault_notes WHERE id = sqlc.arg(id);

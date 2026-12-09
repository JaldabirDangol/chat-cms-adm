-- Players' payout tag and the team's cashout list (docs/api/cashout-v1.md).

-- name: ListPayoutTags :many
SELECT id, customer_id, name, file_id, content_type, updated_at
FROM payout_tags WHERE customer_id = ANY(sqlc.arg(customer_ids)::uuid[])
ORDER BY created_at, id;

-- name: LockPayoutTagOwner :exec
-- Serialises a player's tag changes (the 5-tag limit).
SELECT 1 FROM users WHERE id = $1 FOR UPDATE;

-- name: CountPayoutTags :one
SELECT count(*)::int FROM payout_tags WHERE customer_id = $1;

-- name: InsertPayoutTag :one
INSERT INTO payout_tags (customer_id, name, file_id, content_type)
VALUES (sqlc.arg(customer_id), sqlc.arg(name), sqlc.narg(file_id)::uuid, sqlc.narg(content_type))
RETURNING id, name, file_id, updated_at;

-- name: LockPayoutTag :one
SELECT file_id, content_type FROM payout_tags WHERE id = $1 AND customer_id = $2 FOR UPDATE;

-- name: UpdatePayoutTag :one
UPDATE payout_tags
SET name = sqlc.arg(name), file_id = sqlc.narg(file_id)::uuid, content_type = sqlc.narg(content_type), updated_at = now()
WHERE id = sqlc.arg(id) AND customer_id = sqlc.arg(customer_id)
RETURNING id, name, file_id, updated_at;

-- name: DeletePayoutTag :exec
DELETE FROM payout_tags WHERE id = $1 AND customer_id = $2;

-- name: GetPayoutTagFile :one
SELECT customer_id, content_type FROM payout_tags WHERE file_id = $1;

-- name: InsertCashout :one
INSERT INTO cashouts (customer_id, amount_cents, note, created_by)
VALUES (sqlc.arg(customer_id), sqlc.arg(amount_cents), sqlc.narg(note), sqlc.arg(agent_id))
ON CONFLICT (customer_id) WHERE cleared_at IS NULL DO NOTHING
RETURNING id;

-- name: ClearCashout :execrows
UPDATE cashouts SET cleared_at = now(), cleared_by = sqlc.arg(agent_id)
WHERE id = sqlc.arg(id) AND cleared_at IS NULL;

-- name: ListCashouts :many
SELECT c.id, c.customer_id, c.amount_cents, c.note, c.created_at, c.created_by, cb.name AS created_by_name,
       c.cleared_at, c.cleared_by, cl.name AS cleared_by_name,
       u.name AS customer_name, u.avatar_url AS customer_avatar_url,
       conv.id AS conversation_id
FROM cashouts c
JOIN users u ON u.id = c.customer_id
LEFT JOIN users cb ON cb.id = c.created_by
LEFT JOIN users cl ON cl.id = c.cleared_by
LEFT JOIN conversations conv ON conv.customer_id = c.customer_id
WHERE CASE WHEN sqlc.narg(id)::uuid IS NOT NULL THEN c.id = sqlc.narg(id)::uuid
           WHEN sqlc.arg(pending)::bool THEN c.cleared_at IS NULL
           ELSE c.cleared_at IS NOT NULL END
ORDER BY CASE WHEN sqlc.arg(pending)::bool THEN c.created_at END ASC, c.cleared_at DESC NULLS LAST
LIMIT 100;

-- name: CountPendingCashouts :one
SELECT count(*)::int FROM cashouts WHERE cleared_at IS NULL;

-- name: PendingCashoutForCustomer :one
SELECT id FROM cashouts WHERE customer_id = $1 AND cleared_at IS NULL;

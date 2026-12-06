-- Team settings (docs/api/settings-v1.md) and chat history retention.

-- name: GetSettings :one
SELECT s.chat_retention_months, s.live_wins_banner, s.updated_at, s.updated_by, u.name AS updated_by_name
FROM app_settings s
LEFT JOIN users u ON u.id = s.updated_by
WHERE s.id;

-- name: SetChatRetention :exec
UPDATE app_settings SET chat_retention_months = sqlc.narg(months), updated_at = now(),
       updated_by = sqlc.arg(updated_by)
WHERE id;

-- name: SetLiveWinsBanner :exec
UPDATE app_settings SET live_wins_banner = sqlc.arg(enabled), updated_at = now(),
       updated_by = sqlc.arg(updated_by)
WHERE id;

-- name: ListExpiredMessages :many
-- Oldest first, one batch.
SELECT id FROM messages
WHERE created_at < sqlc.arg(before)::timestamptz
ORDER BY created_at, id
LIMIT sqlc.arg(row_limit);

-- name: ListAttachmentIDsForMessages :many
SELECT id FROM attachments WHERE message_id = ANY(sqlc.arg(message_ids)::uuid[]);

-- name: DeleteMessages :execrows
-- Attachments go with them (ON DELETE CASCADE); read markers become NULL.
DELETE FROM messages WHERE id = ANY(sqlc.arg(ids)::uuid[]);

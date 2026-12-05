-- name: InsertAttachment :one
INSERT INTO attachments (uploader_id, kind, content_type, name, size_bytes, width, height)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id, uploader_id, message_id, position, kind, content_type, name, size_bytes, width, height, created_at;

-- name: DeleteUnsentAttachment :execrows
DELETE FROM attachments WHERE id = $1 AND message_id IS NULL;

-- name: GetAttachmentAccess :one
-- The attachment plus who may read it: the uploader, and (once sent) the conversation's customer.
SELECT a.id, a.uploader_id, a.message_id, a.kind, a.content_type, a.name, a.size_bytes,
       c.customer_id AS conversation_customer_id
FROM attachments a
LEFT JOIN messages m ON m.id = a.message_id
LEFT JOIN conversations c ON c.id = m.conversation_id
WHERE a.id = $1;

-- name: LinkAttachment :execrows
-- Only the uploader's own, still unsent upload can be linked.
UPDATE attachments SET message_id = sqlc.arg(message_id), position = sqlc.arg(position)
WHERE id = sqlc.arg(id) AND uploader_id = sqlc.arg(uploader_id) AND message_id IS NULL;

-- name: ListAttachmentsForMessages :many
SELECT id, uploader_id, message_id, position, kind, content_type, name, size_bytes, width, height, created_at
FROM attachments
WHERE message_id = ANY(sqlc.arg(message_ids)::uuid[])
ORDER BY message_id, position;

-- name: ListStaleUploads :many
-- Unsent uploads older than the cutoff (background sweep).
SELECT id FROM attachments
WHERE message_id IS NULL AND created_at < sqlc.arg(before)::timestamptz
ORDER BY created_at
LIMIT sqlc.arg(row_limit);

-- name: EnsureConversation :exec
INSERT INTO conversations (customer_id) VALUES ($1)
ON CONFLICT (customer_id) DO NOTHING;

-- name: GetConversationByCustomer :one
SELECT c.id, c.customer_id, c.status, c.last_message_at, c.created_at,
       u.email AS customer_email, u.name AS customer_name, u.avatar_url AS customer_avatar_url
FROM conversations c JOIN users u ON u.id = c.customer_id
WHERE c.customer_id = $1;

-- name: GetConversation :one
SELECT c.id, c.customer_id, c.status, c.last_message_at, c.created_at,
       u.email AS customer_email, u.name AS customer_name, u.avatar_url AS customer_avatar_url
FROM conversations c JOIN users u ON u.id = c.customer_id
WHERE c.id = $1;

-- name: ListConversations :many
SELECT c.id, c.customer_id, c.status, c.last_message_at, c.created_at,
       u.email AS customer_email, u.name AS customer_name, u.avatar_url AS customer_avatar_url
FROM conversations c JOIN users u ON u.id = c.customer_id
ORDER BY c.last_message_at DESC NULLS LAST, c.created_at DESC, c.id DESC
LIMIT $1;

-- name: TouchConversation :exec
UPDATE conversations
SET last_message_at = GREATEST(COALESCE(last_message_at, sqlc.arg(at)::timestamptz), sqlc.arg(at)::timestamptz)
WHERE id = sqlc.arg(id);

-- name: InsertMessage :one
-- Returns no row when (sender_id, client_id) already exists: the send is a retry.
INSERT INTO messages (conversation_id, sender_id, client_id, body) VALUES ($1, $2, $3, $4)
ON CONFLICT (sender_id, client_id) DO NOTHING
RETURNING id;

-- name: GetMessage :one
SELECT m.id, m.conversation_id, m.client_id, m.body, m.created_at,
       u.id AS sender_id, u.name AS sender_name, u.avatar_url AS sender_avatar_url, u.role AS sender_role
FROM messages m JOIN users u ON u.id = m.sender_id
WHERE m.id = $1;

-- name: GetMessageByClientID :one
SELECT m.id, m.conversation_id, m.client_id, m.body, m.created_at,
       u.id AS sender_id, u.name AS sender_name, u.avatar_url AS sender_avatar_url, u.role AS sender_role
FROM messages m JOIN users u ON u.id = m.sender_id
WHERE m.sender_id = $1 AND m.client_id = $2;

-- name: ListMessages :many
-- Newest first; the service reverses each page to oldest → newest.
SELECT m.id, m.conversation_id, m.client_id, m.body, m.created_at,
       u.id AS sender_id, u.name AS sender_name, u.avatar_url AS sender_avatar_url, u.role AS sender_role
FROM messages m JOIN users u ON u.id = m.sender_id
WHERE m.conversation_id = $1
ORDER BY m.created_at DESC, m.id DESC
LIMIT $2;

-- name: ListMessagesBefore :many
SELECT m.id, m.conversation_id, m.client_id, m.body, m.created_at,
       u.id AS sender_id, u.name AS sender_name, u.avatar_url AS sender_avatar_url, u.role AS sender_role
FROM messages m JOIN users u ON u.id = m.sender_id
WHERE m.conversation_id = sqlc.arg(conversation_id)
  AND (m.created_at, m.id) < (sqlc.arg(before_created_at)::timestamptz, sqlc.arg(before_id)::uuid)
ORDER BY m.created_at DESC, m.id DESC
LIMIT sqlc.arg(row_limit);

-- name: ListMessagesAfter :many
-- Catch-up: strictly newer than the cursor, oldest first.
SELECT m.id, m.conversation_id, m.client_id, m.body, m.created_at,
       u.id AS sender_id, u.name AS sender_name, u.avatar_url AS sender_avatar_url, u.role AS sender_role
FROM messages m JOIN users u ON u.id = m.sender_id
WHERE m.conversation_id = sqlc.arg(conversation_id)
  AND (m.created_at, m.id) > (sqlc.arg(after_created_at)::timestamptz, sqlc.arg(after_id)::uuid)
ORDER BY m.created_at ASC, m.id ASC
LIMIT sqlc.arg(row_limit);

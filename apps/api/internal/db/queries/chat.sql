-- name: EnsureConversation :exec
INSERT INTO conversations (customer_id) VALUES ($1)
ON CONFLICT (customer_id) DO NOTHING;

-- name: ConversationIDByCustomer :one
SELECT id FROM conversations WHERE customer_id = $1;

-- name: GetConversationRef :one
-- Minimal lookup for authorization and routing (send, messages, typing).
SELECT id, customer_id FROM conversations WHERE id = $1;

-- Conversation views: everything the contract type Conversation needs in one query — the
-- customer, the assignee, the last message with its sender, and the unread count of BOTH sides
-- (customer_unread: agent messages after the customer's marker; agent_unread: customer
-- messages after the team's marker). Customer messages are those sent by customer_id.
-- GetConversationView and ListConversationViews share the same select list.

-- name: GetConversationView :one
SELECT c.id, c.customer_id, c.status, c.last_message_at, c.created_at, c.closed_at,
       c.customer_last_read_message_id, c.agent_last_read_message_id,
       u.email AS customer_email, u.name AS customer_name, u.avatar_url AS customer_avatar_url,
       cn.nickname AS customer_nickname, (cn.scam_flagged_at IS NOT NULL)::boolean AS customer_scam_alert,
       ag.id AS agent_id, ag.name AS agent_name, ag.avatar_url AS agent_avatar_url,
       lm.id AS last_id, lm.client_id AS last_client_id, lm.body AS last_body, lm.created_at AS last_created_at,
       ls.id AS last_sender_id, ls.name AS last_sender_name, ls.avatar_url AS last_sender_avatar_url,
       ls.role AS last_sender_role,
       (SELECT count(*) FROM messages m
        WHERE m.conversation_id = c.id AND m.sender_id <> c.customer_id
          AND (cr.id IS NULL OR (m.created_at, m.id) > (cr.created_at, cr.id)))::int AS customer_unread,
       (SELECT count(*) FROM messages m
        WHERE m.conversation_id = c.id AND m.sender_id = c.customer_id
          AND (ar.id IS NULL OR (m.created_at, m.id) > (ar.created_at, ar.id)))::int AS agent_unread
FROM conversations c
JOIN users u ON u.id = c.customer_id
LEFT JOIN customer_notes cn ON cn.customer_id = c.customer_id
LEFT JOIN users ag ON ag.id = c.assigned_agent_id
LEFT JOIN messages lm ON lm.id = (SELECT m.id FROM messages m WHERE m.conversation_id = c.id
                                  ORDER BY m.created_at DESC, m.id DESC LIMIT 1)
LEFT JOIN users ls ON ls.id = lm.sender_id
LEFT JOIN messages cr ON cr.id = c.customer_last_read_message_id
LEFT JOIN messages ar ON ar.id = c.agent_last_read_message_id
WHERE c.id = $1;

-- name: ListConversationViews :many
-- One inbox page. Conversations without messages are excluded. Keyset pagination on
-- (last_message_at, id) descending; last_message_at only grows, so pages never repeat a row.
SELECT c.id, c.customer_id, c.status, c.last_message_at, c.created_at, c.closed_at,
       c.customer_last_read_message_id, c.agent_last_read_message_id,
       u.email AS customer_email, u.name AS customer_name, u.avatar_url AS customer_avatar_url,
       cn.nickname AS customer_nickname, (cn.scam_flagged_at IS NOT NULL)::boolean AS customer_scam_alert,
       ag.id AS agent_id, ag.name AS agent_name, ag.avatar_url AS agent_avatar_url,
       lm.id AS last_id, lm.client_id AS last_client_id, lm.body AS last_body, lm.created_at AS last_created_at,
       ls.id AS last_sender_id, ls.name AS last_sender_name, ls.avatar_url AS last_sender_avatar_url,
       ls.role AS last_sender_role,
       (SELECT count(*) FROM messages m
        WHERE m.conversation_id = c.id AND m.sender_id <> c.customer_id
          AND (cr.id IS NULL OR (m.created_at, m.id) > (cr.created_at, cr.id)))::int AS customer_unread,
       (SELECT count(*) FROM messages m
        WHERE m.conversation_id = c.id AND m.sender_id = c.customer_id
          AND (ar.id IS NULL OR (m.created_at, m.id) > (ar.created_at, ar.id)))::int AS agent_unread
FROM conversations c
JOIN users u ON u.id = c.customer_id
LEFT JOIN customer_notes cn ON cn.customer_id = c.customer_id
LEFT JOIN users ag ON ag.id = c.assigned_agent_id
LEFT JOIN messages lm ON lm.id = (SELECT m.id FROM messages m WHERE m.conversation_id = c.id
                                  ORDER BY m.created_at DESC, m.id DESC LIMIT 1)
LEFT JOIN users ls ON ls.id = lm.sender_id
LEFT JOIN messages cr ON cr.id = c.customer_last_read_message_id
LEFT JOIN messages ar ON ar.id = c.agent_last_read_message_id
WHERE c.last_message_at IS NOT NULL
  AND (NOT sqlc.arg(unread_only)::bool OR EXISTS (
       SELECT 1 FROM messages m
       WHERE m.conversation_id = c.id AND m.sender_id = c.customer_id
         AND (ar.id IS NULL OR (m.created_at, m.id) > (ar.created_at, ar.id))))
  AND (NOT sqlc.arg(unassigned_only)::bool OR c.assigned_agent_id IS NULL)
  AND (sqlc.narg(assignee)::uuid IS NULL OR c.assigned_agent_id = sqlc.narg(assignee)::uuid)
  AND (sqlc.narg(pattern)::text IS NULL OR u.name ILIKE sqlc.narg(pattern)::text OR u.email ILIKE sqlc.narg(pattern)::text
       OR cn.nickname ILIKE sqlc.narg(pattern)::text)
  AND (sqlc.narg(cursor_at)::timestamptz IS NULL
       OR (c.last_message_at, c.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
ORDER BY c.last_message_at DESC, c.id DESC
LIMIT sqlc.arg(row_limit);

-- name: CountInbox :one
-- Conversations with messages (open and closed), as in the list views; unread = the team has
-- unread customer messages.
SELECT count(*)::int AS all_conversations,
       count(*) FILTER (WHERE c.assigned_agent_id IS NULL)::int AS unassigned,
       count(*) FILTER (WHERE c.assigned_agent_id = sqlc.arg(agent_id)::uuid)::int AS mine,
       count(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM messages m
           WHERE m.conversation_id = c.id AND m.sender_id = c.customer_id
             AND (ar.id IS NULL OR (m.created_at, m.id) > (ar.created_at, ar.id))))::int AS unread
FROM conversations c
LEFT JOIN messages ar ON ar.id = c.agent_last_read_message_id
WHERE c.last_message_at IS NOT NULL;

-- name: AssignConversation :execrows
UPDATE conversations SET assigned_agent_id = sqlc.narg(agent_id)
WHERE id = sqlc.arg(id) AND assigned_agent_id IS DISTINCT FROM sqlc.narg(agent_id);

-- name: AutoAssignConversation :execrows
-- An agent replying to an unassigned conversation becomes its assignee.
UPDATE conversations SET assigned_agent_id = sqlc.arg(agent_id)
WHERE id = sqlc.arg(id) AND assigned_agent_id IS NULL;

-- name: CloseConversation :execrows
UPDATE conversations SET status = 'closed', closed_at = now(), closed_by = sqlc.arg(closed_by)
WHERE id = sqlc.arg(id) AND status = 'open';

-- name: ReopenConversation :execrows
UPDATE conversations SET status = 'open', closed_at = NULL, closed_by = NULL
WHERE id = $1 AND status = 'closed';

-- name: MoveCustomerReadMarker :execrows
-- Forward only by (created_at, id); the message must belong to the conversation.
UPDATE conversations c SET customer_last_read_message_id = m.id
FROM messages m
WHERE c.id = sqlc.arg(id) AND m.id = sqlc.arg(message_id) AND m.conversation_id = c.id
  AND (c.customer_last_read_message_id IS NULL
       OR (m.created_at, m.id) > (SELECT r.created_at, r.id FROM messages r WHERE r.id = c.customer_last_read_message_id));

-- name: MoveAgentReadMarker :execrows
UPDATE conversations c SET agent_last_read_message_id = m.id
FROM messages m
WHERE c.id = sqlc.arg(id) AND m.id = sqlc.arg(message_id) AND m.conversation_id = c.id
  AND (c.agent_last_read_message_id IS NULL
       OR (m.created_at, m.id) > (SELECT r.created_at, r.id FROM messages r WHERE r.id = c.agent_last_read_message_id));

-- name: GetCustomerProfile :one
SELECT u.id, u.name, u.email, u.avatar_url, u.created_at, c.id AS conversation_id,
       (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id)::int AS message_count,
       fm.created_at AS first_message_at
FROM users u
LEFT JOIN conversations c ON c.customer_id = u.id
LEFT JOIN messages fm ON fm.id = (SELECT m.id FROM messages m WHERE m.conversation_id = c.id
                                  ORDER BY m.created_at, m.id LIMIT 1)
WHERE u.id = $1 AND u.role = 'customer';

-- name: TouchConversation :exec
UPDATE conversations
SET last_message_at = GREATEST(COALESCE(last_message_at, sqlc.arg(at)::timestamptz), sqlc.arg(at)::timestamptz)
WHERE id = sqlc.arg(id);

-- name: InsertMessage :one
-- Returns no row when (sender_id, client_id) already exists: the send is a retry.
INSERT INTO messages (conversation_id, sender_id, client_id, body, sent_from) VALUES ($1, $2, $3, $4, $5)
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

-- name: ListQuietCustomers :many
-- Customers whose own last message is older than the cutoff, most recently quiet first
-- (docs/api/agent-v1.md, quiet players). Cursor = (last_message_at, id) of the previous row.
SELECT u.id, u.name, u.email, u.avatar_url, c.id AS conversation_id,
       q.last_at::timestamptz AS last_message_at,
       rc.created_at AS last_reached_chat, re.created_at AS last_reached_email,
       EXISTS (SELECT 1 FROM email_optouts e WHERE e.user_id = u.id) AS email_unsubscribed
FROM conversations c
JOIN users u ON u.id = c.customer_id AND u.role = 'customer'
CROSS JOIN LATERAL (
    SELECT max(m.created_at) AS last_at FROM messages m
    WHERE m.conversation_id = c.id AND m.sender_id = c.customer_id
) q
LEFT JOIN outreach rc ON rc.id = (SELECT o.id FROM outreach o WHERE o.customer_id = u.id
                                  AND o.channel = 'chat' AND o.status <> 'failed'
                                  ORDER BY o.created_at DESC, o.id DESC LIMIT 1)
LEFT JOIN outreach re ON re.id = (SELECT o.id FROM outreach o WHERE o.customer_id = u.id
                                  AND o.channel = 'email' AND o.status <> 'failed'
                                  ORDER BY o.created_at DESC, o.id DESC LIMIT 1)
WHERE q.last_at < sqlc.arg(cutoff)::timestamptz
  AND (sqlc.narg(cursor_at)::timestamptz IS NULL
       OR (q.last_at, u.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
ORDER BY q.last_at DESC, u.id DESC
LIMIT sqlc.arg(row_limit);

-- name: CountQuietCustomers :one
SELECT count(*)::int FROM conversations c
JOIN users u ON u.id = c.customer_id AND u.role = 'customer'
WHERE (SELECT max(m.created_at) FROM messages m
       WHERE m.conversation_id = c.id AND m.sender_id = c.customer_id) < sqlc.arg(cutoff)::timestamptz;

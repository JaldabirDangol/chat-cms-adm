-- Agent dashboard (docs/api/stats-v1.md). Customer messages are those sent by the
-- conversation's customer; everything else is the team's.

-- name: StatsActivity :one
-- Activity in [from_at, to_at). New customers: first customer message ever is in the period.
WITH pm AS (
    SELECT m.sender_id, m.conversation_id, (m.sender_id = c.customer_id) AS from_customer
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    WHERE m.created_at >= sqlc.arg(from_at) AND m.created_at < sqlc.arg(to_at)
)
SELECT count(DISTINCT pm.sender_id) FILTER (WHERE pm.from_customer)::int AS customers,
       count(*) FILTER (WHERE pm.from_customer)::int AS customer_messages,
       count(*) FILTER (WHERE NOT pm.from_customer)::int AS team_messages,
       (SELECT count(DISTINCT x.conversation_id) FROM pm x
        WHERE x.from_customer AND NOT EXISTS (
            SELECT 1 FROM messages p
            WHERE p.conversation_id = x.conversation_id AND p.sender_id = x.sender_id
              AND p.created_at < sqlc.arg(from_at)))::int AS new_customers
FROM pm;

-- name: StatsFirstReplies :one
-- A wait starts with a customer message whose previous message is not the customer's (or
-- none) and ends at the team's next message. median_seconds is -1 when nothing was answered.
WITH waits AS (
    SELECT m.created_at AS asked_at,
           (SELECT min(r.created_at) FROM messages r
            WHERE r.conversation_id = m.conversation_id AND r.sender_id <> c.customer_id
              AND r.created_at > m.created_at) AS answered_at
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    LEFT JOIN LATERAL (
        SELECT p.sender_id FROM messages p
        WHERE p.conversation_id = m.conversation_id AND (p.created_at, p.id) < (m.created_at, m.id)
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT 1
    ) prev ON true
    WHERE m.sender_id = c.customer_id
      AND m.created_at >= sqlc.arg(from_at) AND m.created_at < sqlc.arg(to_at)
      AND (prev.sender_id IS NULL OR prev.sender_id <> c.customer_id)
)
SELECT count(*)::int AS waits,
       count(answered_at)::int AS answered,
       coalesce(percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM answered_at - asked_at)), -1)::float8 AS median_seconds
FROM waits;

-- name: StatsWaiting :one
-- Conversations whose latest message is the customer's, and when the longest wait began.
SELECT count(*)::int AS conversations,
       min(w.since) AS oldest_since
FROM conversations c
JOIN LATERAL (
    SELECT min(m.created_at) AS since FROM messages m
    WHERE m.conversation_id = c.id
      AND m.created_at > coalesce((
          SELECT max(a.created_at) FROM messages a
          WHERE a.conversation_id = c.id AND a.sender_id <> c.customer_id), '-infinity')
) w ON w.since IS NOT NULL
WHERE c.last_message_at IS NOT NULL;

-- name: StatsTotalCustomers :one
SELECT count(*)::int FROM conversations WHERE last_message_at IS NOT NULL;

-- name: StatsDaily :many
-- Customer activity per local day since from_at (days without messages are absent).
SELECT to_char(m.created_at AT TIME ZONE sqlc.arg(tz)::text, 'YYYY-MM-DD')::text AS day,
       count(DISTINCT m.sender_id)::int AS customers,
       count(*)::int AS messages
FROM messages m
JOIN conversations c ON c.id = m.conversation_id AND m.sender_id = c.customer_id
WHERE m.created_at >= sqlc.arg(from_at)
GROUP BY 1;

-- name: StatsHourly :many
-- Customer messages per local hour of day since from_at.
SELECT extract(hour FROM m.created_at AT TIME ZONE sqlc.arg(tz)::text)::int AS hour,
       count(*)::int AS messages
FROM messages m
JOIN conversations c ON c.id = m.conversation_id AND m.sender_id = c.customer_id
WHERE m.created_at >= sqlc.arg(from_at)
GROUP BY 1;

-- name: StatsAgents :many
-- Every agent's messages and conversations replied in during [from_at, to_at).
SELECT u.id, u.name, u.avatar_url,
       count(m.id)::int AS messages,
       count(DISTINCT m.conversation_id)::int AS conversations
FROM users u
LEFT JOIN messages m ON m.sender_id = u.id
    AND m.created_at >= sqlc.arg(from_at) AND m.created_at < sqlc.arg(to_at)
WHERE u.role = 'agent'
GROUP BY u.id
ORDER BY messages DESC, lower(u.name), u.id;

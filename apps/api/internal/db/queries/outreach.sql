-- Outreach to quiet players, message templates, email opt-outs (docs/api/outreach-v1.md).

-- name: LockOutreachTarget :one
-- Locks the customer's row so two sends to the same player can't both pass the cooldown check.
SELECT u.id, u.email, COALESCE(n.nickname, u.name)::text AS display_name,
       c.id AS conversation_id, lm.created_at AS last_message_at, lr.created_at AS last_reached_at,
       EXISTS (SELECT 1 FROM email_optouts e WHERE e.user_id = u.id) AS unsubscribed
FROM users u
JOIN conversations c ON c.customer_id = u.id
LEFT JOIN customer_notes n ON n.customer_id = u.id
LEFT JOIN messages lm ON lm.id = (SELECT m.id FROM messages m
                                  WHERE m.conversation_id = c.id AND m.sender_id = u.id
                                  ORDER BY m.created_at DESC, m.id DESC LIMIT 1)
LEFT JOIN outreach lr ON lr.id = (SELECT o.id FROM outreach o
                                  WHERE o.customer_id = u.id AND o.channel = sqlc.arg(channel)
                                    AND o.status <> 'failed'
                                  ORDER BY o.created_at DESC, o.id DESC LIMIT 1)
WHERE u.id = sqlc.arg(id) AND u.role = 'customer'
FOR UPDATE OF u;

-- name: InsertOutreach :one
INSERT INTO outreach (customer_id, agent_id, channel, subject, body, status, run_after,
                      unsubscribe_token, sent_at)
VALUES (sqlc.arg(customer_id), sqlc.arg(agent_id), sqlc.arg(channel), sqlc.narg(subject), sqlc.arg(body),
        sqlc.arg(status), sqlc.narg(run_after), sqlc.narg(unsubscribe_token), sqlc.narg(sent_at))
RETURNING id;

-- name: ClaimOutreachEmails :many
-- Leases due emails to this worker: run_after moves to the lease end, so a crashed worker's
-- rows come back after the lease.
UPDATE outreach o
SET run_after = sqlc.arg(lease_until)::timestamptz, attempts = o.attempts + 1
FROM users u
WHERE u.id = o.customer_id
  AND o.id IN (SELECT q.id FROM outreach q
               WHERE q.status = 'queued' AND q.run_after <= sqlc.arg(due)::timestamptz
               ORDER BY q.run_after
               LIMIT sqlc.arg(row_limit)
               FOR UPDATE SKIP LOCKED)
RETURNING o.id, u.email, o.subject, o.body, o.unsubscribe_token, o.attempts,
          EXISTS (SELECT 1 FROM email_optouts e WHERE e.user_id = o.customer_id) AS unsubscribed;

-- name: MarkOutreachSent :exec
UPDATE outreach SET status = 'sent', sent_at = sqlc.arg(sent_at), run_after = NULL, error = NULL
WHERE id = sqlc.arg(id);

-- name: RetryOutreach :exec
UPDATE outreach SET run_after = sqlc.arg(run_after), error = sqlc.arg(error)
WHERE id = sqlc.arg(id) AND status = 'queued';

-- name: FailOutreach :exec
UPDATE outreach SET status = 'failed', run_after = NULL, error = sqlc.arg(error)
WHERE id = sqlc.arg(id);

-- name: GetOutreachByToken :one
SELECT customer_id FROM outreach WHERE unsubscribe_token = $1;

-- name: InsertEmailOptout :exec
INSERT INTO email_optouts (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING;

-- name: ListMessageTemplates :many
SELECT id, title, subject, body, updated_at FROM message_templates ORDER BY lower(title), id;

-- name: CountMessageTemplates :one
SELECT count(*)::int FROM message_templates;

-- name: InsertMessageTemplate :one
INSERT INTO message_templates (title, subject, body) VALUES ($1, $2, $3)
RETURNING id, title, subject, body, updated_at;

-- name: UpdateMessageTemplate :one
UPDATE message_templates SET title = $2, subject = $3, body = $4, updated_at = now()
WHERE id = $1
RETURNING id, title, subject, body, updated_at;

-- name: DeleteMessageTemplate :execrows
DELETE FROM message_templates WHERE id = $1;

-- name: ListCustomersForExport :many
-- docs/api/export-v1.md: every customer, newest first.
SELECT u.id, u.name, u.email, u.created_at,
       n.nickname, n.agent_note, n.customer_note, n.scam_flagged_at, n.scam_reason,
       fm.created_at AS first_message_at, lm.created_at AS last_message_at,
       COALESCE(mm.total, 0)::int AS messages,
       COALESCE(mm.web, 0)::int AS from_website, COALESCE(mm.app, 0)::int AS from_app,
       rc.created_at AS last_reached_chat, re.created_at AS last_reached_email,
       EXISTS (SELECT 1 FROM email_optouts e WHERE e.user_id = u.id) AS email_unsubscribed
FROM users u
LEFT JOIN customer_notes n ON n.customer_id = u.id
LEFT JOIN conversations c ON c.customer_id = u.id
LEFT JOIN LATERAL (
    SELECT count(*) AS total,
           count(*) FILTER (WHERE m.sent_from = 'web') AS web,
           count(*) FILTER (WHERE m.sent_from = 'app') AS app
    FROM messages m WHERE m.conversation_id = c.id AND m.sender_id = u.id
) mm ON true
LEFT JOIN messages fm ON fm.id = (SELECT m.id FROM messages m WHERE m.conversation_id = c.id
                                  AND m.sender_id = u.id ORDER BY m.created_at, m.id LIMIT 1)
LEFT JOIN messages lm ON lm.id = (SELECT m.id FROM messages m WHERE m.conversation_id = c.id
                                  AND m.sender_id = u.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1)
LEFT JOIN outreach rc ON rc.id = (SELECT o.id FROM outreach o WHERE o.customer_id = u.id
                                  AND o.channel = 'chat' AND o.status <> 'failed'
                                  ORDER BY o.created_at DESC, o.id DESC LIMIT 1)
LEFT JOIN outreach re ON re.id = (SELECT o.id FROM outreach o WHERE o.customer_id = u.id
                                  AND o.channel = 'email' AND o.status <> 'failed'
                                  ORDER BY o.created_at DESC, o.id DESC LIMIT 1)
WHERE u.role = 'customer'
ORDER BY u.created_at DESC, u.id DESC;

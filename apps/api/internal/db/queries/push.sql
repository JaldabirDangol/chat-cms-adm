-- Push notifications (docs/api/push-v1.md).

-- name: ReleasePushToken :exec
-- The phone signed in again: its token leaves the old session.
DELETE FROM push_devices WHERE token = $1 AND session_id <> $2;

-- name: UpsertPushDevice :exec
INSERT INTO push_devices (session_id, token, sound) VALUES ($1, $2, $3)
ON CONFLICT (session_id) DO UPDATE SET token = EXCLUDED.token, sound = EXCLUDED.sound, updated_at = now();

-- name: DeletePushDeviceOfSession :exec
DELETE FROM push_devices WHERE session_id = $1;

-- name: DeletePushDeviceToken :exec
-- Only if the device still has the token that failed (it may have registered a new one).
DELETE FROM push_devices WHERE id = $1 AND token = $2;

-- name: EnqueuePush :exec
-- One row per phone of the other side. Ordered so concurrent sends lock rows in the same order.
INSERT INTO push_pending (device_id, conversation_id, run_after)
SELECT d.id, c.id, sqlc.arg(run_after)::timestamptz
FROM conversations c
JOIN users u ON (sqlc.arg(from_customer)::bool AND u.role = 'agent')
             OR (NOT sqlc.arg(from_customer)::bool AND u.id = c.customer_id)
JOIN sessions s ON s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > now()
JOIN push_devices d ON d.session_id = s.id
WHERE c.id = sqlc.arg(conversation_id)
ORDER BY d.id
ON CONFLICT (device_id, conversation_id) DO UPDATE
SET version = push_pending.version + 1, attempts = 0,
    run_after = LEAST(push_pending.run_after, EXCLUDED.run_after);

-- name: ClaimPush :many
-- Leases due rows: if the process dies, they become due again after the lease.
UPDATE push_pending p SET attempts = p.attempts + 1, run_after = sqlc.arg(lease_until)::timestamptz
FROM (SELECT q.device_id, q.conversation_id FROM push_pending q
      WHERE q.run_after <= sqlc.arg(due)::timestamptz
      ORDER BY q.run_after LIMIT sqlc.arg(row_limit) FOR UPDATE SKIP LOCKED) due
WHERE p.device_id = due.device_id AND p.conversation_id = due.conversation_id
RETURNING p.device_id, p.conversation_id, p.attempts, p.version;

-- name: GetPushContent :one
-- The newest message the device's side has not read. No row: signed out, or all read.
SELECT d.token, d.sound, u.role, cu.name AS customer_name, cn.nickname, lm.body,
       (SELECT count(*) FROM attachments a WHERE a.message_id = lm.id)::int AS files,
       (SELECT count(*) FROM attachments a WHERE a.message_id = lm.id AND a.kind = 'image')::int AS images
FROM push_devices d
JOIN sessions s ON s.id = d.session_id AND s.revoked_at IS NULL AND s.expires_at > now()
JOIN users u ON u.id = s.user_id
JOIN conversations c ON c.id = sqlc.arg(conversation_id) AND (u.role = 'agent' OR u.id = c.customer_id)
JOIN users cu ON cu.id = c.customer_id
LEFT JOIN customer_notes cn ON cn.customer_id = c.customer_id
LEFT JOIN messages r ON r.id = CASE WHEN u.role = 'agent' THEN c.agent_last_read_message_id
                                    ELSE c.customer_last_read_message_id END
JOIN messages lm ON lm.id = (
    SELECT m.id FROM messages m
    WHERE m.conversation_id = c.id AND (m.sender_id = c.customer_id) = (u.role = 'agent')
    ORDER BY m.created_at DESC, m.id DESC LIMIT 1)
WHERE d.id = sqlc.arg(device_id) AND (r.id IS NULL OR (lm.created_at, lm.id) > (r.created_at, r.id));

-- name: ListPushUnread :many
-- The device's side's unread messages from the other side, newest first, with how many there are
-- in all (docs/api/push-v1.md). Same membership rules as GetPushContent.
SELECT m.body,
       (SELECT count(*) FROM attachments a WHERE a.message_id = m.id)::int AS files,
       (SELECT count(*) FROM attachments a WHERE a.message_id = m.id AND a.kind = 'image')::int AS images,
       count(*) OVER ()::int AS total
FROM push_devices d
JOIN sessions s ON s.id = d.session_id
JOIN users u ON u.id = s.user_id
JOIN conversations c ON c.id = sqlc.arg(conversation_id) AND (u.role = 'agent' OR u.id = c.customer_id)
LEFT JOIN messages r ON r.id = CASE WHEN u.role = 'agent' THEN c.agent_last_read_message_id
                                    ELSE c.customer_last_read_message_id END
JOIN messages m ON m.conversation_id = c.id AND (m.sender_id = c.customer_id) = (u.role = 'agent')
WHERE d.id = sqlc.arg(device_id) AND (r.id IS NULL OR (m.created_at, m.id) > (r.created_at, r.id))
ORDER BY m.created_at DESC, m.id DESC
LIMIT sqlc.arg(row_limit);

-- name: CountPushBadge :one
-- The number on the app icon (docs/api/push-v1.md): for the team, conversations with unread
-- customer messages (CountInbox's unread); for a customer, their unread team messages.
SELECT (CASE WHEN u.role = 'agent' THEN (
           SELECT count(*) FROM conversations c
           LEFT JOIN messages ar ON ar.id = c.agent_last_read_message_id
           WHERE c.last_message_at IS NOT NULL AND EXISTS (
               SELECT 1 FROM messages m
               WHERE m.conversation_id = c.id AND m.sender_id = c.customer_id
                 AND (ar.id IS NULL OR (m.created_at, m.id) > (ar.created_at, ar.id))))
        ELSE (
           SELECT count(*) FROM conversations c
           LEFT JOIN messages cr ON cr.id = c.customer_last_read_message_id
           JOIN messages m ON m.conversation_id = c.id AND m.sender_id <> c.customer_id
           WHERE c.customer_id = u.id
             AND (cr.id IS NULL OR (m.created_at, m.id) > (cr.created_at, cr.id)))
        END)::int AS badge
FROM push_devices d
JOIN sessions s ON s.id = d.session_id
JOIN users u ON u.id = s.user_id
WHERE d.id = sqlc.arg(device_id);

-- name: FinishPush :exec
DELETE FROM push_pending WHERE device_id = $1 AND conversation_id = $2 AND version = $3;

-- name: RetryPush :exec
UPDATE push_pending SET run_after = $4 WHERE device_id = $1 AND conversation_id = $2 AND version = $3;

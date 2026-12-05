-- name: GetCustomerNotes :one
SELECT n.customer_id, n.nickname, n.agent_note, n.agent_note_updated_at,
       ag.id AS agent_note_by_id, ag.name AS agent_note_by_name, ag.avatar_url AS agent_note_by_avatar_url,
       n.customer_note, n.customer_note_updated_at,
       n.scam_flagged_at, n.scam_reason,
       sf.id AS scam_by_id, sf.name AS scam_by_name, sf.avatar_url AS scam_by_avatar_url
FROM customer_notes n
LEFT JOIN users ag ON ag.id = n.agent_note_updated_by
LEFT JOIN users sf ON sf.id = n.scam_flagged_by
WHERE n.customer_id = $1;

-- name: SetNickname :exec
INSERT INTO customer_notes (customer_id, nickname) VALUES ($1, $2)
ON CONFLICT (customer_id) DO UPDATE SET nickname = EXCLUDED.nickname;

-- name: SetAgentNote :exec
INSERT INTO customer_notes (customer_id, agent_note, agent_note_updated_at, agent_note_updated_by)
VALUES (sqlc.arg(customer_id), sqlc.narg(note), now(), sqlc.arg(agent_id))
ON CONFLICT (customer_id) DO UPDATE
SET agent_note = EXCLUDED.agent_note, agent_note_updated_at = now(), agent_note_updated_by = EXCLUDED.agent_note_updated_by;

-- name: SetCustomerNote :exec
INSERT INTO customer_notes (customer_id, customer_note, customer_note_updated_at)
VALUES (sqlc.arg(customer_id), sqlc.narg(note), now())
ON CONFLICT (customer_id) DO UPDATE
SET customer_note = EXCLUDED.customer_note, customer_note_updated_at = now();

-- name: SetScamAlert :exec
-- Flag (keeping the original flag time/agent when only the reason changes) or unflag.
INSERT INTO customer_notes (customer_id, scam_flagged_at, scam_flagged_by, scam_reason)
VALUES (sqlc.arg(customer_id), now(), sqlc.arg(agent_id), sqlc.narg(reason))
ON CONFLICT (customer_id) DO UPDATE
SET scam_flagged_at = COALESCE(customer_notes.scam_flagged_at, now()),
    scam_flagged_by = COALESCE(customer_notes.scam_flagged_by, EXCLUDED.scam_flagged_by),
    scam_reason = EXCLUDED.scam_reason;

-- name: ClearScamAlert :exec
UPDATE customer_notes SET scam_flagged_at = NULL, scam_flagged_by = NULL, scam_reason = NULL
WHERE customer_id = $1;

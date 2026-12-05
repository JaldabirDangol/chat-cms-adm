-- Agent inbox (contract: docs/api/agent-v1.md): assignment, closing, and read markers.
--
-- Read markers point at the last message each side has read. Agents share one marker (shared
-- team inbox). They only move forward by (created_at, id); unread counts are computed from
-- them in queries. ON DELETE SET NULL so deleting a message never blocks on a marker.

ALTER TABLE conversations
    ADD COLUMN assigned_agent_id             uuid REFERENCES users (id),
    ADD COLUMN closed_at                     timestamptz,
    ADD COLUMN closed_by                     uuid REFERENCES users (id),
    ADD COLUMN customer_last_read_message_id uuid REFERENCES messages (id) ON DELETE SET NULL,
    ADD COLUMN agent_last_read_message_id    uuid REFERENCES messages (id) ON DELETE SET NULL;

-- Inbox views (all / unassigned / closed) and keyset pagination by (last_message_at, id).
CREATE INDEX conversations_status_activity_idx ON conversations (status, last_message_at DESC, id DESC);
-- "Mine" view and counts per assignee.
CREATE INDEX conversations_assignee_idx ON conversations (assigned_agent_id, status, last_message_at DESC);

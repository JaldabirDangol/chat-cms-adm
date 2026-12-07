-- Push notifications to the apps (docs/api/push-v1.md).
-- A device belongs to a session, not a user: team phones share one user, and signing out one
-- phone must stop only its pushes.
CREATE TABLE push_devices (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL UNIQUE REFERENCES sessions (id) ON DELETE CASCADE,
    token      text NOT NULL UNIQUE CHECK (char_length(token) BETWEEN 1 AND 4096),
    sound      boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Work for the delivery worker: one row per device and conversation, so a burst of messages is
-- one push. version changes with every new message, so finishing an older send never removes
-- the work of a newer message.
CREATE TABLE push_pending (
    device_id       uuid NOT NULL REFERENCES push_devices (id) ON DELETE CASCADE,
    conversation_id uuid NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
    run_after       timestamptz NOT NULL,
    attempts        integer NOT NULL DEFAULT 0,
    version         bigint NOT NULL DEFAULT 1,
    PRIMARY KEY (device_id, conversation_id)
);
CREATE INDEX push_pending_due_idx ON push_pending (run_after);
CREATE INDEX push_pending_conversation_idx ON push_pending (conversation_id);

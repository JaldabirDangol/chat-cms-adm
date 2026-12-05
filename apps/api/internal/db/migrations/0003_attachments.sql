-- Attachments (contract: docs/api/attachments-v1.md).
--
-- A file is uploaded first (message_id NULL, owned by uploader_id) and linked to a message
-- when the message is sent. The bytes live in the attachment store (UPLOAD_DIR), keyed by id.
-- A message may now have an empty body when it carries attachments; the service enforces
-- "non-empty body or at least one attachment".

ALTER TABLE messages DROP CONSTRAINT messages_body_check;
ALTER TABLE messages ADD CONSTRAINT messages_body_check CHECK (char_length(body) <= 4000);

CREATE TABLE attachments (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    uploader_id  uuid NOT NULL REFERENCES users (id),
    message_id   uuid REFERENCES messages (id) ON DELETE CASCADE,
    position     smallint,
    kind         text NOT NULL CHECK (kind IN ('image', 'file')),
    content_type text NOT NULL,
    name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    size_bytes   bigint NOT NULL CHECK (size_bytes > 0),
    width        int,
    height       int,
    created_at   timestamptz NOT NULL DEFAULT now(),
    CHECK ((message_id IS NULL) = (position IS NULL))
);
CREATE INDEX attachments_message_idx ON attachments (message_id, position);
-- Sweep of unsent uploads.
CREATE INDEX attachments_unsent_idx ON attachments (created_at) WHERE message_id IS NULL;

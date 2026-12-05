-- Initial schema: users, sessions, conversations, messages (contract: docs/api/chat-v1.md).
--
-- Emails are stored lowercased (enforced by a CHECK) with a plain unique constraint instead of
-- the citext extension, so the schema needs no extensions and works in any schema/search_path.
-- gen_random_uuid() is built in since PostgreSQL 13.

CREATE TABLE users (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    google_sub  text UNIQUE,                 -- NULL for dev-login users that never used Google
    email       text NOT NULL UNIQUE CHECK (email = lower(email) AND email <> ''),
    name        text NOT NULL,
    avatar_url  text,
    role        text NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'agent')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Only the SHA-256 of the session token is stored; the raw token lives in the cookie.
CREATE TABLE sessions (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash   bytea NOT NULL UNIQUE,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    revoked_at   timestamptz
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

-- One ongoing conversation per customer.
CREATE TABLE conversations (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id     uuid NOT NULL UNIQUE REFERENCES users (id),
    status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    last_message_at timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversations_activity_idx ON conversations (last_message_at DESC NULLS LAST, created_at DESC);

-- created_at uses clock_timestamp() so messages inserted in one transaction still order by time.
-- (sender_id, client_id) makes sends idempotent; NULL client ids never conflict.
CREATE TABLE messages (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
    sender_id       uuid NOT NULL REFERENCES users (id),
    client_id       uuid,
    body            text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
    created_at      timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT messages_sender_client_key UNIQUE (sender_id, client_id)
);
CREATE INDEX messages_conversation_idx ON messages (conversation_id, created_at DESC, id DESC);

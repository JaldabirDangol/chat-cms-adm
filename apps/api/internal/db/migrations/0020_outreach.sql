-- Messaging quiet players by chat or email, saved texts, email opt-outs
-- (docs/api/outreach-v1.md).

CREATE TABLE outreach (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    agent_id          uuid REFERENCES users (id) ON DELETE SET NULL,
    channel           text NOT NULL CHECK (channel IN ('chat', 'email')),
    subject           text CHECK (char_length(subject) BETWEEN 1 AND 150),
    body              text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
    status            text NOT NULL CHECK (status IN ('sent', 'queued', 'failed')),
    attempts          integer NOT NULL DEFAULT 0,
    run_after         timestamptz, -- queued email: when the worker may try it next
    error             text,
    unsubscribe_token text UNIQUE, -- email only
    created_at        timestamptz NOT NULL DEFAULT now(),
    sent_at           timestamptz,
    CHECK ((channel = 'email') = (subject IS NOT NULL)),
    CHECK ((channel = 'email') = (unsubscribe_token IS NOT NULL))
);
CREATE INDEX outreach_customer_idx ON outreach (customer_id, channel, created_at DESC);
CREATE INDEX outreach_queue_idx ON outreach (run_after) WHERE status = 'queued';

CREATE TABLE email_optouts (
    user_id    uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE message_templates (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title      text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 60),
    subject    text CHECK (char_length(subject) BETWEEN 1 AND 150),
    body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

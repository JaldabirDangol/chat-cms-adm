-- Players' payout tag and the team's cashout list (docs/api/cashout-v1.md).

CREATE TABLE payout_tags (
    customer_id  uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    file_id      uuid UNIQUE, -- optional image in the attachment store
    content_type text,
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CHECK ((file_id IS NULL) = (content_type IS NULL))
);

CREATE TABLE cashouts (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 100000000),
    note         text CHECK (char_length(note) BETWEEN 1 AND 500),
    created_by   uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    cleared_at   timestamptz,
    cleared_by   uuid REFERENCES users (id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX cashouts_one_pending_idx ON cashouts (customer_id) WHERE cleared_at IS NULL;
CREATE INDEX cashouts_pending_idx ON cashouts (created_at) WHERE cleared_at IS NULL;
CREATE INDEX cashouts_cleared_idx ON cashouts (cleared_at DESC) WHERE cleared_at IS NOT NULL;

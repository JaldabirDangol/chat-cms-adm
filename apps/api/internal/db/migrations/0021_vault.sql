-- The team's hidden notes behind a PIN (docs/api/vault-v1.md).

CREATE TABLE vault_pin (
    id         boolean PRIMARY KEY DEFAULT true CHECK (id),
    pin_hash   text NOT NULL, -- pbkdf2-sha256$iterations$salt$key
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE vault_notes (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title      text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 100),
    body       text NOT NULL CHECK (char_length(body) <= 10000),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid REFERENCES users (id) ON DELETE SET NULL,
    updated_by uuid REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX vault_notes_updated_idx ON vault_notes (updated_at DESC, id DESC);

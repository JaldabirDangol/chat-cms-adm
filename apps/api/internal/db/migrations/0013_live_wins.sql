-- Live wins banner (docs/api/live-wins-v1.md).
ALTER TABLE app_settings ADD COLUMN live_wins_banner boolean NOT NULL DEFAULT false;

CREATE TABLE live_wins (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    player     text NOT NULL CHECK (char_length(player) BETWEEN 1 AND 40),
    game       text NOT NULL CHECK (char_length(game) BETWEEN 1 AND 60),
    amount     text NOT NULL CHECK (char_length(amount) BETWEEN 1 AND 30),
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX live_wins_created_at_idx ON live_wins (created_at DESC, id DESC);

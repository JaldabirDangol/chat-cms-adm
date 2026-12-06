-- Mobile Google sign-in handoff (docs/api/chat-v1.md, docs/phases/09-mobile-plan.md §5.2).
-- The callback stores a single-use code (hashed, 60 s) bound to the app's PKCE challenge; the
-- app exchanges code + verifier for a mobile session token. A row is deleted when it is used.
CREATE TABLE auth_handoffs (
    code_hash  bytea PRIMARY KEY,
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    challenge  text NOT NULL CHECK (char_length(challenge) = 43),
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_handoffs_expires_idx ON auth_handoffs (expires_at);

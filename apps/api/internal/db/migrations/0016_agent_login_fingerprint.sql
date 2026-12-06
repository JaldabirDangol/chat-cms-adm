-- Fingerprint of the configured agent login (docs/api/profile-v1.md, "Signed-in devices").
-- At start-up the API compares AGENT_LOGIN_EMAIL + AGENT_LOGIN_PASSWORD with it; when they
-- changed, every session of the previous agent-login user is revoked. One row at most.
-- fingerprint is PBKDF2-SHA256 with a random salt ("pbkdf2-sha256$<iter>$<salt>$<hash>").
CREATE TABLE agent_login_fingerprint (
    id          boolean PRIMARY KEY DEFAULT true CHECK (id),
    email       text NOT NULL,
    fingerprint text NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
);

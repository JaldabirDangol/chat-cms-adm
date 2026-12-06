-- Sessions for the mobile apps (docs/api/chat-v1.md, docs/phases/09-mobile-plan.md §5.1).
-- Same table, same hashed token: an app sends it as `Authorization: Bearer`. Mobile sessions
-- slide (expiry renewed on use); web sessions keep their absolute lifetime. device_name labels
-- a phone in the future "signed-in devices" list. last_seen_at already exists (0001).
ALTER TABLE sessions
    ADD COLUMN client text NOT NULL DEFAULT 'web' CHECK (client IN ('web', 'mobile')),
    ADD COLUMN device_name text CHECK (char_length(device_name) BETWEEN 1 AND 100);

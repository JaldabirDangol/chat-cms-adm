-- Team-wide settings (docs/api/settings-v1.md). Exactly one row.
CREATE TABLE app_settings (
    id                    boolean PRIMARY KEY DEFAULT true CHECK (id),
    chat_retention_months int CHECK (chat_retention_months IN (3, 6, 12, 24)),
    updated_at            timestamptz,
    updated_by            uuid REFERENCES users (id) ON DELETE SET NULL
);

INSERT INTO app_settings (id) VALUES (true);

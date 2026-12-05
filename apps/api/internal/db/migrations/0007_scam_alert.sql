-- Scam alert on a customer (agents only; contract: docs/api/notes-v1.md).
-- Flagged when scam_flagged_at is set; the reason is cleared when the flag is removed.
ALTER TABLE customer_notes
    ADD COLUMN scam_flagged_at timestamptz,
    ADD COLUMN scam_flagged_by uuid REFERENCES users (id),
    ADD COLUMN scam_reason     text CHECK (char_length(scam_reason) BETWEEN 1 AND 500),
    ADD CONSTRAINT customer_notes_scam_reason_needs_flag
        CHECK (scam_reason IS NULL OR scam_flagged_at IS NOT NULL);

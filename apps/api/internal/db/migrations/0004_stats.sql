-- Agent dashboard stats (contract: docs/api/stats-v1.md) scan messages by time period.
CREATE INDEX messages_created_idx ON messages (created_at);

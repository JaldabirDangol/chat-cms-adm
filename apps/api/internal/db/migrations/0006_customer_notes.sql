-- Nicknames and notes per customer (contract: docs/api/notes-v1.md).
-- nickname and agent_note are agents-only; customer_note is written by the customer and read
-- by agents. Lengths are in characters; empty values are stored as NULL by the service.
CREATE TABLE customer_notes (
    customer_id              uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    nickname                 text CHECK (char_length(nickname) BETWEEN 1 AND 60),
    agent_note               text CHECK (char_length(agent_note) BETWEEN 1 AND 2000),
    agent_note_updated_at    timestamptz,
    agent_note_updated_by    uuid REFERENCES users (id),
    customer_note            text CHECK (char_length(customer_note) BETWEEN 1 AND 2000),
    customer_note_updated_at timestamptz
);

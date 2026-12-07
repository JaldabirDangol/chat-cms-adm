-- The customer a win belongs to, when the agent picked one: the customer app shows their
-- picture (docs/api/live-wins-v1.md). 0018 is the visitors page.
ALTER TABLE live_wins ADD COLUMN customer_id uuid REFERENCES users (id) ON DELETE SET NULL;
CREATE INDEX live_wins_customer_id_idx ON live_wins (customer_id) WHERE customer_id IS NOT NULL;

-- A player can keep several payout tags (docs/api/cashout-v1.md).

ALTER TABLE payout_tags DROP CONSTRAINT payout_tags_pkey;
ALTER TABLE payout_tags ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE payout_tags ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE payout_tags ADD PRIMARY KEY (id);
CREATE INDEX payout_tags_customer_idx ON payout_tags (customer_id, created_at, id);

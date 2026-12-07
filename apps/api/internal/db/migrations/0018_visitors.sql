-- Website visitors, and whether customers text from the website or the app
-- (docs/api/visitors-v1.md). 0014-0017 are on the mobile branch.

-- NULL: sent before this was recorded, or by an agent.
ALTER TABLE messages ADD COLUMN sent_from text CHECK (sent_from IN ('web', 'app'));

CREATE TABLE page_views (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    visitor_id uuid NOT NULL, -- random, from the browser; not a user
    created_at timestamptz NOT NULL DEFAULT now(),
    path       text NOT NULL CHECK (char_length(path) BETWEEN 1 AND 200),
    referrer   text CHECK (char_length(referrer) <= 253),
    country    text CHECK (country ~ '^[A-Z]{2}$'),
    device     text NOT NULL CHECK (device IN ('mobile', 'tablet', 'desktop')),
    browser    text,
    os         text
);

CREATE INDEX page_views_created_at_idx ON page_views (created_at);
CREATE INDEX page_views_visitor_idx ON page_views (visitor_id, created_at);

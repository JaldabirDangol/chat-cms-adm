-- Gallery: photos the team publishes on the website, by category (docs/api/gallery-v1.md).
-- Category names are data, set by agents. Files live in the attachment store by photo id.

CREATE TABLE gallery_categories (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
    position   integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX gallery_categories_name_key ON gallery_categories (lower(name));

-- created_at uses clock_timestamp() so photos uploaded in one transaction still order by time.
CREATE TABLE gallery_photos (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id  uuid NOT NULL REFERENCES gallery_categories (id) ON DELETE CASCADE,
    content_type text NOT NULL,
    size_bytes   bigint NOT NULL CHECK (size_bytes > 0),
    width        integer,
    height       integer,
    uploaded_by  uuid NOT NULL REFERENCES users (id),
    created_at   timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX gallery_photos_category_idx ON gallery_photos (category_id, created_at DESC, id DESC);
CREATE INDEX gallery_photos_created_idx ON gallery_photos (created_at DESC, id DESC);

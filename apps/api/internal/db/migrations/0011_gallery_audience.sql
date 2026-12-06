-- Who sees a gallery photo (docs/api/gallery-v1.md): all customers, or selected ones only.
ALTER TABLE gallery_photos
    ADD COLUMN audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'selected'));

CREATE TABLE gallery_photo_viewers (
    photo_id    uuid NOT NULL REFERENCES gallery_photos (id) ON DELETE CASCADE,
    customer_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    PRIMARY KEY (photo_id, customer_id)
);

CREATE INDEX gallery_photo_viewers_customer_idx ON gallery_photo_viewers (customer_id);

-- Optional link under a gallery photo: text shown to customers and where it goes
-- (docs/api/gallery-v1.md). Both or neither.
ALTER TABLE gallery_photos
    ADD COLUMN link_text text CHECK (char_length(link_text) BETWEEN 1 AND 60),
    ADD COLUMN link_url  text CHECK (char_length(link_url) BETWEEN 1 AND 2048),
    ADD CONSTRAINT gallery_photos_link_pair CHECK ((link_text IS NULL) = (link_url IS NULL));

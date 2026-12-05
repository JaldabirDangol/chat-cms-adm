-- Optional text under a gallery photo (docs/api/gallery-v1.md). Blank is stored as NULL.
ALTER TABLE gallery_photos
    ADD COLUMN caption text CHECK (char_length(caption) BETWEEN 1 AND 500);

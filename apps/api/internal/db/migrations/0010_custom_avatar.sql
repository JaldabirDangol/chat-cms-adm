-- Uploaded profile pictures (docs/api/profile-v1.md). avatar_url stays the picture to show;
-- google_avatar_url keeps Google's so removing an upload can fall back to it.
ALTER TABLE users
    ADD COLUMN google_avatar_url   text,
    ADD COLUMN avatar_file_id      uuid UNIQUE,
    ADD COLUMN avatar_content_type text,
    ADD CONSTRAINT users_avatar_file_pair
        CHECK ((avatar_file_id IS NULL) = (avatar_content_type IS NULL));

UPDATE users SET google_avatar_url = avatar_url WHERE avatar_url IS NOT NULL;

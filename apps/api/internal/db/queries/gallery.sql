-- Gallery (docs/api/gallery-v1.md).

-- name: ListGalleryCategories :many
SELECT c.id, c.name, c.position,
       (SELECT count(*) FROM gallery_photos p WHERE p.category_id = c.id)::int AS photo_count
FROM gallery_categories c
ORDER BY c.position, c.created_at, c.id;

-- name: GetGalleryCategory :one
SELECT c.id, c.name, c.position,
       (SELECT count(*) FROM gallery_photos p WHERE p.category_id = c.id)::int AS photo_count
FROM gallery_categories c
WHERE c.id = sqlc.arg(id);

-- name: InsertGalleryCategory :one
INSERT INTO gallery_categories (name, position)
VALUES (sqlc.arg(name), (SELECT coalesce(max(position), -1) + 1 FROM gallery_categories))
RETURNING id;

-- name: RenameGalleryCategory :execrows
UPDATE gallery_categories SET name = sqlc.arg(name) WHERE id = sqlc.arg(id);

-- name: SetGalleryCategoryPosition :execrows
UPDATE gallery_categories SET position = sqlc.arg(position) WHERE id = sqlc.arg(id);

-- name: ListGalleryCategoryIDs :many
SELECT id FROM gallery_categories ORDER BY id FOR UPDATE;

-- name: GalleryCategoryPhotoIDs :many
SELECT id FROM gallery_photos WHERE category_id = sqlc.arg(category_id);

-- name: DeleteGalleryCategory :execrows
DELETE FROM gallery_categories WHERE id = sqlc.arg(id);

-- name: InsertGalleryPhoto :one
INSERT INTO gallery_photos (category_id, content_type, size_bytes, width, height, uploaded_by)
VALUES (sqlc.arg(category_id), sqlc.arg(content_type), sqlc.arg(size_bytes), sqlc.narg(width), sqlc.narg(height), sqlc.arg(uploaded_by))
RETURNING *;

-- name: GetGalleryPhoto :one
SELECT * FROM gallery_photos WHERE id = sqlc.arg(id);

-- name: ListGalleryPhotos :many
-- Newest first, keyset by (created_at, id); category optional.
SELECT * FROM gallery_photos
WHERE (sqlc.narg(category_id)::uuid IS NULL OR category_id = sqlc.narg(category_id))
  AND (sqlc.narg(cursor_at)::timestamptz IS NULL
       OR (created_at, id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg(row_limit);

-- name: MoveGalleryPhoto :one
UPDATE gallery_photos SET category_id = sqlc.arg(category_id) WHERE id = sqlc.arg(id)
RETURNING *;

-- name: DeleteGalleryPhoto :execrows
DELETE FROM gallery_photos WHERE id = sqlc.arg(id);

-- name: SetGalleryPhotoCaption :one
UPDATE gallery_photos SET caption = sqlc.narg(caption) WHERE id = sqlc.arg(id)
RETURNING *;

-- name: SetGalleryPhotoLink :one
UPDATE gallery_photos SET link_text = sqlc.narg(link_text), link_url = sqlc.narg(link_url)
WHERE id = sqlc.arg(id)
RETURNING *;

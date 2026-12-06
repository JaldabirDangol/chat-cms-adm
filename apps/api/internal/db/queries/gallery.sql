-- Gallery (docs/api/gallery-v1.md).

-- Photos a viewer can see: viewer_id NULL = an agent (everything); otherwise a customer sees
-- photos for all customers and the selected-only photos they are listed on.

-- name: ListGalleryCategories :many
SELECT c.id, c.name, c.position,
       (SELECT count(*) FROM gallery_photos p
        WHERE p.category_id = c.id AND (sqlc.narg(viewer_id)::uuid IS NULL OR p.audience = 'all'
                 OR EXISTS (SELECT 1 FROM gallery_photo_viewers v
                            WHERE v.photo_id = p.id AND v.customer_id = sqlc.narg(viewer_id)::uuid)))::int AS photo_count
FROM gallery_categories c
ORDER BY c.position, c.created_at, c.id;

-- name: GetGalleryCategory :one
SELECT c.id, c.name, c.position,
       (SELECT count(*) FROM gallery_photos p
        WHERE p.category_id = c.id AND (sqlc.narg(viewer_id)::uuid IS NULL OR p.audience = 'all'
                 OR EXISTS (SELECT 1 FROM gallery_photo_viewers v
                            WHERE v.photo_id = p.id AND v.customer_id = sqlc.narg(viewer_id)::uuid)))::int AS photo_count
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
SELECT * FROM gallery_photos p WHERE p.id = sqlc.arg(id) AND (sqlc.narg(viewer_id)::uuid IS NULL OR p.audience = 'all'
                 OR EXISTS (SELECT 1 FROM gallery_photo_viewers v
                            WHERE v.photo_id = p.id AND v.customer_id = sqlc.narg(viewer_id)::uuid));

-- name: ListGalleryPhotos :many
-- Newest first, keyset by (created_at, id); category optional.
SELECT * FROM gallery_photos p
WHERE (sqlc.narg(category_id)::uuid IS NULL OR p.category_id = sqlc.narg(category_id))
  AND (sqlc.narg(viewer_id)::uuid IS NULL OR p.audience = 'all'
                 OR EXISTS (SELECT 1 FROM gallery_photo_viewers v
                            WHERE v.photo_id = p.id AND v.customer_id = sqlc.narg(viewer_id)::uuid))
  AND (sqlc.narg(cursor_at)::timestamptz IS NULL
       OR (p.created_at, p.id) < (sqlc.narg(cursor_at)::timestamptz, sqlc.narg(cursor_id)::uuid))
ORDER BY p.created_at DESC, p.id DESC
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

-- name: SetGalleryPhotoAudience :one
UPDATE gallery_photos SET audience = sqlc.arg(audience) WHERE id = sqlc.arg(id)
RETURNING *;

-- name: ClearGalleryPhotoViewers :exec
DELETE FROM gallery_photo_viewers WHERE photo_id = sqlc.arg(photo_id);

-- name: AddGalleryPhotoViewers :exec
INSERT INTO gallery_photo_viewers (photo_id, customer_id)
SELECT sqlc.arg(photo_id)::uuid, unnest(sqlc.arg(customer_ids)::uuid[]);

-- name: CountCustomers :one
SELECT count(*)::int FROM users WHERE id = ANY(sqlc.arg(ids)::uuid[]) AND role = 'customer';

-- name: ListGalleryPhotoViewers :many
SELECT v.photo_id, u.id, u.name, u.email, u.avatar_url
FROM gallery_photo_viewers v
JOIN users u ON u.id = v.customer_id
WHERE v.photo_id = ANY(sqlc.arg(photo_ids)::uuid[])
ORDER BY v.photo_id, lower(u.name), u.id;

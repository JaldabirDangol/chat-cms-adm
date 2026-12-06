# Gallery API v1 — photos by category

Photos the team publishes on the website, grouped into categories the team names
(owner's request 2026-12-05). Same conventions as [chat-v1.md](chat-v1.md) (errors, CSRF,
`limit`/`cursor`). Change this file first, then api, admin and web.

## Decisions

- **Uploaded from the agent inbox, not Mino** (owner's choice, see DECISIONS.md): reuses the
  attachment pipeline (`internal/media` sniffing + metadata stripping, `internal/storage`).
- **Photo with optional text** (owner's request 2026-12-06, replaces “photo only”): each photo
  may have a caption, 1–500 characters of plain text (line breaks kept), set or changed by
  agents after upload and shown under the photo on the website. No title or price.
- **Optional link** (owner's request 2026-12-06): each photo may have one link, a pair of
  *text* (what customers see, 1–60 characters, one line) and *url* (where it goes: an absolute
  `https://` or `http://` address, ≤ 2048 characters, no credentials). Both or neither. The
  website opens it in a new tab with `rel="noopener noreferrer nofollow"`, under the caption.
- **Categories are data**: any agent can create, rename, reorder and delete them. No names are
  built in. Deleting a category deletes its photos (the UI confirms with the count first).
- **Signed-in read only** (owner's request): the gallery is part of the chat area, so listing
  and viewing photos needs a session (customer or agent); anonymous → 401. A photo's bytes
  never change, so the browser caches them privately for a long time.
- **Who sees a photo** (owner's request 2026-12-06): each photo is for **all customers**
  (default, as before) or for **selected customers** only, chosen by agents in the inbox
  (1–200 customers). A selected-only photo does not exist for anyone else: it is left out of
  the photo list and of `photoCount`, and its image answers 404. Agents always see every photo.
  The customer list of a photo is shown to agents only. Caveat: a customer who already loaded
  the image keeps it in their own browser cache after being removed from the list.
- Images only: JPEG, PNG, GIF, WebP (sniffed, not trusted from the client), ≤ 10 MB.
  Metadata (EXIF, GPS) is removed before storing. No thumbnails yet: the original is served.

## Types

```ts
type GalleryCategory = {
  id: string;
  name: string;          // 1–40 characters, unique (case-insensitive)
  photoCount: number;     // photos the caller can see
};

type GalleryPhoto = {
  id: string;
  categoryId: string;
  url: string;           // "/api/gallery/photos/{id}" — needs a session
  contentType: string;
  width: number | null;
  height: number | null;
  caption: string | null; // plain text, ≤ 500 characters
  link: { text: string; url: string } | null;
  audience: "all" | "selected";
  // Agents only (absent for customers): who can see a "selected" photo, sorted by name.
  viewers?: { id: string; name: string; email: string; avatarUrl: string | null }[];
  createdAt: string;
};
```

## Read endpoints (signed in)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/gallery` | `{ categories: GalleryCategory[] }` in the team's order. |
| GET | `/api/gallery/photos?category=&limit=30&cursor=` | `{ photos: GalleryPhoto[], nextCursor: string \| null }`, newest first. `category` optional (all photos without it); unknown category → 404. `limit` 1–100. |
| GET | `/api/gallery/photos/{id}` | The image. `Cache-Control: private, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff`, sandbox CSP. 404 if unknown. |

## Agent endpoints

Agents only (403 otherwise). Same-origin POST (CSRF).

| Method | Path | Notes |
|---|---|---|
| POST | `/api/agent/gallery/categories` | `{ name }` → 201 `{ category }`. Added last. Duplicate name → 409 `conflict`. |
| POST | `/api/agent/gallery/categories/order` | `{ ids: string[] }` — every category exactly once, in the new order → 204. Otherwise 422. |
| POST | `/api/agent/gallery/categories/{id}` | Rename: `{ name }` → `{ category }`. 404 / 409 as above. |
| POST | `/api/agent/gallery/categories/{id}/delete` | Deletes the category and all its photos → 204. 404 if unknown. |
| POST | `/api/agent/gallery/photos` | `multipart/form-data`: part `category` (id) **before** part `file` (one image). → 201 `{ photo }`. Not an image / unreadable → 422; > 10 MB → 413; unknown category → 404. Rate limit 120 uploads / 10 min per agent (429). |
| POST | `/api/agent/gallery/photos/{id}/move` | `{ categoryId }` → `{ photo }`. |
| POST | `/api/agent/gallery/photos/{id}/caption` | `{ caption: string \| null }` (trimmed; blank or null removes it; > 500 characters → 422) → `{ photo }`. 404 if unknown. |
| POST | `/api/agent/gallery/photos/{id}/link` | `{ link: { text, url } \| null }` (both trimmed; null removes it). Text blank / > 60 characters / line break, or url not an absolute http(s) address / with user:password / > 2048 characters → 422. → `{ photo }`. 404 if unknown. |
| POST | `/api/agent/gallery/photos/{id}/audience` | `{ audience: "all" }` or `{ audience: "selected", customerIds: string[] }` (1–200 ids, no duplicates, each an existing **customer**; otherwise 422). Replaces the list. → `{ photo }`. 404 if unknown. Customers to pick from: `GET /api/agent/customers?q=` ([agent-v1.md](agent-v1.md)). |
| POST | `/api/agent/gallery/photos/{id}/delete` | → 204. 404 if unknown. |

## Database — migration 0005 (+ 0008: `gallery_photos.caption text null, 1–500 chars`; 0009: `link_text`, `link_url`, both null or both set)

```
gallery_categories (id, name 1–40 chars, position int, created_at)
  unique index on lower(name)
gallery_photos (id, category_id → gallery_categories ON DELETE CASCADE, content_type,
                size_bytes > 0, width, height, uploaded_by → users, created_at)
  index (category_id, created_at desc, id desc), index (created_at desc, id desc)
```

Migration 0011: `gallery_photos.audience text not null default 'all'` (`all` / `selected`) and
`gallery_photo_viewers (photo_id → gallery_photos ON DELETE CASCADE, customer_id → users
ON DELETE CASCADE, primary key (photo_id, customer_id))`, index on `customer_id`.

Files live in the attachment store under the photo's id. Row and file are written together
(file stored before commit, removed if the commit fails); deleting removes rows first, then
files (best effort, logged).

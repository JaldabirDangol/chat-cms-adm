# Profile API v1 — profile picture

Everyone signed in (customers on the website, agents in the inbox) can replace their
profile picture and go back to the Google one (owner's request 2026-12-06). Same
conventions as [chat-v1.md](chat-v1.md) (errors, CSRF). Change this file first, then api,
admin and web.

## Decisions

- **Uploaded picture wins over Google's.** Signing in with Google refreshes the Google
  picture (kept separately) but never replaces an uploaded one. Removing the uploaded
  picture shows the Google one again (or initials when there is none).
- **The browser prepares the picture**: it crops the chosen image to a centred square and
  resizes it to 256 × 256 before upload, so the server needs no image library. The server
  still sniffs the type (JPEG, PNG, GIF, WebP), strips metadata (`internal/media`) and caps
  the size at **2 MB**.
- **Who can see it**: any `avatarUrl` the API returns. Customers can load only their own
  uploaded picture (agents' pictures are never sent to customers, see `SUPPORT_NAME` in
  chat-v1); agents can load anyone's. Others get 404.
- A new upload gets a new id (and URL), so files are cached as immutable and old ones are
  deleted. Other open screens show the new picture on their next refresh (no live event).
- Rate limit: 20 changes per 10 minutes per user (429).

## Type change

```ts
type User = { /* chat-v1 fields */ customAvatar: boolean }; // true when avatarUrl is an upload
```

`avatarUrl` is either the Google URL (`https://…`) or `/api/avatars/{id}` (needs a session).

## Endpoints (signed in, any role)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/me/avatar` | `multipart/form-data`, one part `file` (an image). → `{ user }`. Not an image / unreadable → 422; > 2 MB → 413; 429 when rate limited. |
| POST | `/api/me/avatar/delete` | Back to the Google picture (or none). → `{ user }`. Idempotent. |
| GET | `/api/avatars/{id}` | The image. `Cache-Control: private, max-age=31536000, immutable`, `nosniff`, sandbox CSP. 404 if unknown or not visible to the caller. |

## Database — migration 0010

```
users + google_avatar_url text null     -- last picture from Google
      + avatar_file_id uuid null unique -- uploaded picture in the attachment store
      + avatar_content_type text null   -- set together with avatar_file_id
```

`users.avatar_url` stays the picture to show (upload URL or Google URL), so every query that
reads it is unchanged. Existing `avatar_url` values are copied into `google_avatar_url`.

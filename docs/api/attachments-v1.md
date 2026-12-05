# Chat API v1 — attachments (phase 4, first part)

Extends [chat-v1.md](chat-v1.md) and [agent-v1.md](agent-v1.md). Change this file first, then
api, web and admin.

## Decisions

- **Two steps:** upload the file (`POST /api/attachments`), then send a message that names the
  uploaded ids. The outbox stores only ids, so a queued message with attachments survives a
  reload and retries stay idempotent.
- **Storage:** local disk under `UPLOAD_DIR` for now (no new infrastructure; see DECISIONS).
  Files are never served statically: every download goes through the API and is authorized by
  the session cookie. DigitalOcean Spaces (private bucket, signed URLs) replaces the disk
  store in phase 8 behind the same interface.
- **Type is sniffed** from the bytes (`http.DetectContentType`), never taken from the
  filename or the browser. Allowlist below; everything else (including SVG and HTML) → 422.
- **Privacy:** JPEG EXIF is removed except the orientation tag (so phone photos still display
  upright); PNG `eXIf`/text chunks and WebP `EXIF`/`XMP` chunks are removed. GPS and camera
  data are never stored.
- Images render inline (the API sends the sniffed image type); every other file is sent with
  `Content-Disposition: attachment`. All downloads carry `X-Content-Type-Options: nosniff` and
  `Content-Security-Policy: default-src 'none'; sandbox`.

## Limits

| | |
|---|---|
| Max file size | 10 MiB |
| Max attachments per message | 10 |
| Upload rate | 30 / min per user → 429 |
| Allowed types | `image/jpeg`, `image/png`, `image/gif`, `image/webp` (kind `image`); `application/pdf`, `text/plain`, `application/zip` (kind `file`; zip covers .docx/.xlsx) |
| File name | Taken from the upload, path stripped, control characters removed, max 200 characters; `file` when empty |

## Types

```ts
type Attachment = {
  id: string;
  kind: "image" | "file";
  name: string;                 // display name
  contentType: string;          // sniffed
  size: number;                 // bytes, after metadata removal
  width: number | null;         // images whose size the API can read (jpeg/png/gif)
  height: number | null;
  url: string;                  // "/api/attachments/{id}" — same-origin, cookie-authorized
};

type Message = {
  // … everything from chat-v1 …
  body: string;                 // 0..4000 chars after trim; may be "" only with attachments
  attachments: Attachment[];    // in send order; [] for plain text
};
```

## Endpoints

| Method | Path | Notes |
|---|---|---|
| POST | `/api/attachments` | Customers and agents. `multipart/form-data` with one part `file`. 201 `{ "attachment": Attachment }`. Too big → 413 `validation`; type not allowed / empty / no `file` part → 422. The upload belongs to the uploader until a message uses it. |
| GET | `/api/attachments/{id}` | The file. Allowed for: the uploader (before it is sent), agents (any sent attachment), the customer whose conversation it was sent in. Everyone else, unknown or malformed id → 404. `Cache-Control: private, max-age=300`. |

Send (`POST …/messages`, customer and agent) accepts `attachmentIds?: string[]` (0..10 unique
UUIDs). `body` may then be empty. Every id must be the sender's own upload not yet used by
another message, else 422 "An attachment was not found or was already sent." and nothing is
stored. A retry with the same `clientId` returns the stored message (attachments included).

Unsent uploads older than 24 h are deleted by a background sweep (hourly).

## Database — migration 0003

```
messages: body check relaxed to char_length(body) <= 4000 (empty allowed only with attachments,
          enforced by the service)
attachments(id uuid pk, uploader_id fk→users, message_id fk→messages on delete cascade null,
            position smallint null, kind text check in (image, file), content_type text,
            name text, size_bytes bigint > 0, width int null, height int null, created_at)
  index (message_id, position); index (created_at) where message_id is null
```

## Environment

| Var | Default | |
|---|---|---|
| `UPLOAD_DIR` | `./data/uploads` | Created at startup (0700). Must be on persistent storage in production. |

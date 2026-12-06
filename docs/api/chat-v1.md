# Chat API v1 — contract

Shared contract between `apps/api` (Go) and `apps/web` (customer chat page).
Change this file first, then both sides. Extended by [agent-v1.md](agent-v1.md) and
[attachments-v1.md](attachments-v1.md) (messages carry `attachments`; body may be empty with them).

## Decisions

- **Customers sign in with Google only** (OpenID Connect, authorization-code flow + PKCE, handled
  by the API). No customer passwords.
- **Chat requires sign-in** (like Messenger). Anonymous users see a sign-in screen.
- **One ongoing conversation per customer** (Business Suite style). Created on first open.
- **Agents** are Google accounts whose email is in `AGENT_EMAILS` (comma-separated allowlist).
  The admin inbox UI comes later; agent endpoints exist now so replies can be tested.
- **Agent password login**: when `AGENT_LOGIN_EMAIL` and `AGENT_LOGIN_PASSWORD` are set,
  `POST /api/auth/password` signs in that one email as an agent (the agent inbox uses only this;
  see [agent-v1.md](agent-v1.md) "Configuration"). Customers never use it.
- **Dev login**: when `DEV_LOGIN=true` (never in production) `POST /api/auth/dev-login` signs in
  any email without Google, so the app works locally before a Google client exists.
- Messages are **persisted before** the API acknowledges them or broadcasts them.
- Same-origin in development: the web dev server (`:3000`) proxies `/api` (including the
  WebSocket) to the API (`:8080`). Cookies are therefore first-party.

## Conventions

- Base path `/api`. JSON bodies, `Content-Type: application/json`.
- Times: RFC 3339 UTC strings. IDs: UUID strings.
- Errors: HTTP status + `{"error": {"code": "string", "message": "string"}}`.
  Codes: `unauthorized` 401, `forbidden` 403, `not_found` 404, `validation` 422,
  `bad_request` 400, `rate_limited` 429, `internal` 500.
- Auth: session cookie `lqz_session` (HttpOnly, SameSite=Lax, Secure when `PUBLIC_URL` is https).
  Only the SHA-256 of the token is stored.
- CSRF: every non-GET request must have an `Origin` header equal to `PUBLIC_URL`'s origin
  (or `Sec-Fetch-Site: same-origin`). Otherwise 403 `forbidden`.

## Types

```ts
type User = {
  id: string; email: string; name: string; avatarUrl: string | null;
  role: "customer" | "agent";
  customAvatar: boolean; // uploaded picture, see profile-v1.md
};

type Message = {
  id: string;
  conversationId: string;
  clientId: string | null;     // sender-generated UUID for dedupe / optimistic UI
  sender: { id: string; name: string; avatarUrl: string | null; role: "customer" | "agent" };
  body: string;                // plain text, 1..4000 chars after trim
  createdAt: string;
};

type Conversation = {
  id: string;
  customer: { id: string; name: string; email: string; avatarUrl: string | null };
  status: "open" | "closed";
  lastMessageAt: string | null;
  createdAt: string;
};
```

## Auth endpoints

| Method | Path | Notes |
|---|---|---|
| GET | `/api/auth/google/start?redirect=/chat` | 302 to Google. Stores state + PKCE verifier + nonce in a short-lived HttpOnly cookie. `redirect` must be a relative path starting with `/` (not `//`), default `/chat`. |
| GET | `/api/auth/google/callback` | Validates state, exchanges code, validates ID token claims (`iss`, `aud`, `exp`, `nonce`, `email_verified`). Upserts user by Google `sub`. Creates session. 302 to `redirect`. On failure 302 to `/chat?auth_error=1`. |
| POST | `/api/auth/dev-login` | Only when `DEV_LOGIN=true`, else 404. Body `{ "email": string, "name": string }`. Returns `{ "user": User }` and sets cookie. |
| POST | `/api/auth/password` | Only when agent password login is configured, else 404. Body `{ "email": string, "password": string }` (password 1..200 chars). Wrong email or password → 401 `unauthorized` "Email or password is incorrect." (same message for both). Success: user upserted by email with role `agent`, returns `{ "user": User }` and sets cookie. Rate limit 10 / min per IP → 429. |
| POST | `/api/auth/logout` | Revokes session, clears cookie. 204. |
| GET | `/api/me` | `{ "user": User }` or 401. |
| GET | `/api/auth/config` | `{ "google": boolean, "devLogin": boolean, "passwordLogin": boolean, "supportName": string }` — which sign-in options to show, and the name customers see for the team (`SUPPORT_NAME`). |

## Customer chat

| Method | Path | Notes |
|---|---|---|
| GET | `/api/chat/conversation` | Returns `{ "conversation": Conversation }`, creating it if absent. Customers only (agents 403). |
| GET | `/api/chat/conversation/messages?before=<messageId>&limit=50` | `{ "messages": Message[], "hasMore": boolean }`, **oldest → newest** within the page. `limit` 1..100, default 50. `before` pages older; `after` returns newer (catch-up, see below). `before`+`after` together, a malformed limit, or a cursor that is not a message of this conversation → 422. |
| POST | `/api/chat/conversation/messages` | Body `{ "body": string, "clientId": string(uuid) }` (`clientId` required). Returns 201 `{ "message": Message }`. Same `clientId` from the same sender returns the **existing** message with 200 (idempotent, no second broadcast); reusing it for a different conversation → 422. Rate limit: 20 messages / 10 s per user → 429. |

## Agent endpoints (no UI yet)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/agent/conversations?limit=50` | `{ "conversations": Conversation[] }` newest activity first. Agents only. |
| GET | `/api/agent/conversations/{id}/messages?before=&after=&limit=` | Same shape as customer list. Unknown or malformed `{id}` → 404. |
| POST | `/api/agent/conversations/{id}/messages` | Same body/response/idempotency as customer send. |

## WebSocket

`GET /api/ws` — upgrade; requires session cookie and same-origin `Origin`. 401 without a valid
session, 403 for a missing/foreign `Origin` (checked first).

Close codes sent by the server: 1001 server shutting down, 1008 session ended (logout) or idle
timeout, 1013 send queue overflow (reconnect and catch up with `after`).

Server → client events (JSON text frames):

```ts
{ "type": "message.created", "message": Message }
{ "type": "pong" }
```

Client → server:

```ts
{ "type": "ping" }
```

Delivery: customers receive events for their own conversation; agents receive all
conversations. A message is broadcast only after it is committed. Server pings/expects
activity; idle connections closed after 60 s without frames. Clients reconnect with backoff and
refetch messages after reconnect (events are not replayed). Clients dedupe by `id` and match
their own optimistic messages by `clientId`.

## Reliability & real-time requirements (production grade)

**No message is ever lost or duplicated; delivery is instant.**

Server:
- Send path: validate → insert in a transaction → commit → respond → broadcast. The HTTP
  response is the delivery acknowledgement; nothing is acknowledged before commit.
- Idempotency by `(sender_id, client_id)` (unique index; handle the insert race with
  `ON CONFLICT DO NOTHING` + re-select), so client retries can never create duplicates.
- **Gap-free catch-up**: list endpoints also accept `after=<messageId>` (mutually exclusive with
  `before`): returns messages strictly newer than that message, oldest → newest, `limit` max 100,
  `hasMore` true if more remain. Ordering key is `(created_at, id)`; `created_at` uses
  `clock_timestamp()` so ordering inside a conversation is stable.
- WebSocket hub: per-connection buffered send queue; if a client's queue is full the server
  **closes that connection** (code 1013/1008) rather than silently dropping events — the client
  reconnects and catches up with `after`. Write timeout 10 s. Server sends WebSocket pings every
  25 s; closes after 60 s with no pong/frames.
- Session checked on WS connect; WS closed when the session is revoked (logout).
- Graceful shutdown on SIGTERM: stop accepting, close sockets with 1001 (going away), drain HTTP
  (timeout 15 s), close DB pool.
- `GET /healthz` (process up) and `GET /readyz` (DB reachable). Request IDs, structured JSON
  logs (`LOG_FORMAT=json`), panic recovery, security headers, request body limits, server
  timeouts (read header 10 s, idle 120 s; no write timeout on `/api/ws`).
- Rate limits: message sends 20 / 10 s per user; dev-login, password login and OAuth start 10 / min per IP.
- Single instance by design (in-memory hub). Documented upgrade path: PostgreSQL
  `LISTEN/NOTIFY` fan-out if we ever run more than one API instance.

Client:
- **Outbox**: every outgoing message gets a `clientId` and is written to a persistent outbox
  (localStorage, per user) *before* the request. It is removed only after the server
  acknowledges (200/201). Pending items are retried automatically with backoff on reconnect,
  `online` event, page load and tab focus — same `clientId`, so retries are safe. 4xx
  validation errors mark the message failed (manual retry/delete); network/5xx/429 keep retrying.
- **Catch-up**: on every (re)connect, fetch `after=<newest known message id>` until
  `hasMore=false`, then apply live events. Events and fetched pages are merged by `id`
  (dedupe) and optimistic messages are replaced by `clientId`.
- Reconnect immediately on `online` / tab visible; exponential backoff with jitter
  (0.5 s → 15 s cap) otherwise. Connection state shown honestly.

Notifications (in-browser, this iteration):
- When a new message from the *other side* arrives and the tab is hidden: increment an unread
  count in `document.title` ("(2) Chat — Lucy Queen Zone") and, if the user granted permission,
  show a system `Notification` (title = sender name, body = text preview truncated to 120
  chars, `tag` = conversation id so they stack). Clicking focuses the tab. Cleared when visible.
- Permission is requested only from an explicit "Enable notifications" control, never on load.
- **Sound:** a short chime for live `message.created` events from the other side, unless the tab
  is visible, focused and showing that conversation (agents: the open one). Not for history or
  catch-up. Throttled to one per 1.2 s; on by default, switchable (localStorage `lqz.sound.v1`).
  Browsers allow audio only after the first click/key press on the page.
- Web push (notifications with the site closed) needs a service worker + VAPID keys and is
  scheduled for the notifications phase — not faked here.

## Database (migration 0001)

```
users(id uuid pk, google_sub text unique null, email citext unique, name text, avatar_url text null,
      role text check in (customer, agent), created_at, updated_at)
sessions(id uuid pk, user_id fk→users on delete cascade, token_hash bytea unique,
         created_at, last_seen_at, expires_at, revoked_at null)
conversations(id uuid pk, customer_id fk→users unique, status text check in (open, closed),
              last_message_at null, created_at)
messages(id uuid pk, conversation_id fk→conversations on delete cascade, sender_id fk→users,
         client_id uuid null, body text check length 1..4000, created_at)
  unique (sender_id, client_id); index (conversation_id, created_at desc, id desc)
```

(`citext` extension, or store lowercased email with a plain unique index — implementer's
choice, documented in the migration. **Implemented:** lowercased email with `CHECK (email = lower(email))`
and a plain unique constraint; `messages.created_at` defaults to `clock_timestamp()`.)

## Environment (`apps/api`)

| Var | Default | |
|---|---|---|
| `DATABASE_URL` | — required | `postgres://lqz:lqz@localhost:5434/lqz?sslmode=disable` in dev |
| `ADDR` | `:8080` | |
| `PUBLIC_URL` | `http://localhost:3000` | Origin of the website; used for CSRF, cookie Secure flag, OAuth redirect URI `${PUBLIC_URL}/api/auth/google/callback` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | — | Google sign-in disabled if unset |
| `AGENT_EMAILS` | — | Comma-separated agent allowlist |
| `DEV_LOGIN` | `false` | Enables dev login. Refuse to start if true and `PUBLIC_URL` is https. |
| `SESSION_TTL` | `720h` | Absolute session lifetime |
| `LOG_FORMAT` | `text` | `text` or `json` (production) |
| `SUPPORT_NAME` | `Lucy Queen Zone` | Shown to customers for every agent. Everything sent to a customer (messages, `lastMessage`, `assignedAgent`, `message.created`, `conversation.updated`, `typing`) carries this name and no avatar for agents; agents see real names. Max 60 characters. |
| `TRUST_PROXY` | `false` | Take the client IP (rate limits, logs) from the right-most `X-Forwarded-For` entry; enable behind exactly one reverse proxy |

# Architecture overview

## System

```
                         ┌──────────────── one DigitalOcean VPS (Dokploy + Traefik, HTTPS) ───────────────┐
                         │                                                                                  │
 Customer browser ──────►│  web  (TanStack Start, SSR)  ──/api proxy──┐                                     │
   site + /chat          │                                            ▼                                     │
                         │                                   api  (Go: chi, pgx, sqlc, WebSockets)          │
 Agent browser ─────────►│  admin (TanStack Start)  ──/api proxy──►   │  auth · users · chat · realtime ·   │
   inbox                 │                                            │  notifications · attachments · audit │
                         │                                            ▼                                     │
 Mobile app (later) ────►│                                    PostgreSQL 17 (platform DB)                   │
                         │                                                                                  │
                         │  mino (Go CMS, separate service) ──► PostgreSQL (mino DB, same server ok)        │
                         └──────────────────────────────────────────────────────────────────────────────────┘
                                         │                                  │
                                         ▼                                  ▼
                              Google OIDC (sign-in)          DigitalOcean Spaces (attachments, CMS media)
```

- **Same-origin API.** Browsers talk to `web` / `admin`; `/api/*` (including the WebSocket) is
  routed to `api` — by the Vite proxy in development, by Traefik path routing in production.
  Cookies stay first-party, no CORS needed, CSRF is an Origin check.
- **Mino is independent.** The website's server reads published content from Mino's REST API
  with a read-only token (phase 7). Platform data never goes into Mino and vice versa.

## Backend modules (`apps/api`)

Modular monolith. Dependencies point downward: HTTP → services → db.

| Module | Responsibility | Phase |
|---|---|---|
| `config` | Env vars → typed config, validation at startup | 2 |
| `db` | pgx pool, embedded migrations (advisory lock), sqlc queries | 2 |
| `httpx` | JSON helpers, error envelope, body limits, request IDs, recovery, security headers, Origin check | 2 |
| `auth` | Google OIDC flow, dev login, sessions, rate limits | 2 |
| `users` | Users, roles (customer / agent), lookup | 2 |
| `chat` | Conversations, messages, pagination, idempotent send | 2 |
| `realtime` | WebSocket hub, per-connection queues, event fan-out | 2 |
| `assignments` | Assignment, open/closed, inbox queries | 3 |
| `presence` / `receipts` | Typing, online status, delivered/read | 4 |
| `attachments` | Upload, scanning/validation, Spaces, signed URLs | 4 |
| `team` / `audit` / `notes` / `labels` | Admin management | 5 |
| `notifications` | Web push, email, preferences, background worker | 6 |
| `server` | Router assembly, lifecycle, graceful shutdown | 2 |

Rule: handlers are thin (decode → authorize → call service → encode). Business rules live in
services and are tested there.

## Frontend structure

| App | Key parts |
|---|---|
| `apps/web` | `routes/` (pages), `components/` (UI), `content/` (site copy → Mino later), `lib/api` (fetch + Zod schemas), `lib/realtime` (socket, outbox, catch-up) |
| `apps/admin` | Same conventions. Shared code moves to `packages/` only when both apps need it (expected: `packages/api-client`, `packages/ui`). |

Presentation is separated from logic: pure functions (merge, dedupe, grouping, outbox) are unit
tested; components only render.

## Key request flows

**Sign in with Google**
`/chat` → "Continue with Google" → `GET /api/auth/google/start` (state + PKCE + nonce cookie)
→ Google → `GET /api/auth/google/callback` (verify, exchange code, validate ID token, upsert
user, create session cookie) → redirect `/chat`.

**Send a message** — see [REALTIME.md](REALTIME.md#send-path).

**Page load of /chat**
SSR renders the shell (no session data on the server) → client fetches `/api/me` →
`/api/chat/conversation` → latest messages → opens WebSocket → flushes outbox → catch-up.

## Environments

| | Development | Production |
|---|---|---|
| web | `bun dev` on :3000, proxies `/api` → :8080 | container, behind Traefik |
| api | `make run` on :8080 | container, `/api` path on the same domain |
| DB | `docker compose up -d db` on :5434 | PostgreSQL container, persistent volume, backups |
| Auth | dev login + optional Google client | Google only, `DEV_LOGIN` forbidden |
| Logs | pretty | JSON to stdout |

## Scaling path (only when needed)

1. Vertical: bigger VPS (the API is small; PostgreSQL is the main consumer).
2. Second API instance → replace in-memory fan-out with PostgreSQL `LISTEN/NOTIFY`; sticky
   sessions not required because every client catches up via `after`.
3. Separate DB server / managed PostgreSQL.
Redis, queues or Kubernetes are not planned.

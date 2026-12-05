# Decision log

Newest first. Each entry: decision, why, consequences. Add one for every significant choice.

## 2026-12-05 — Business is game top-ups (ordered and supported through chat)
Site copy reworded around top-ups: hero "Top up your game, one chat away", main CTA
"Start a top-up" → /chat. Real games, prices, payment methods and contact details will be
provided by the owner later — none are invented. Focus for now: the website.

## 2026-12-05 — Production-grade reliability for chat from phase 2
Messages must be instant, never lost, never duplicated. → Persist-before-ack, client outbox,
`clientId` idempotency, `after` catch-up, close slow consumers instead of dropping events.
See [architecture/REALTIME.md](architecture/REALTIME.md).

## 2026-12-05 — In-tab notifications now, web push later
Browser `Notification` + title unread count work without infrastructure. Web push needs a
service worker, VAPID keys and a delivery worker → phase 6.

## 2026-12-05 — Chat requires sign-in; one conversation per customer
Like Messenger / Business Suite. Prevents anonymous spam, gives agents identity and history.

## 2026-12-05 — Customers sign in with Google only
No passwords → no password storage, recovery or reset flows. Original "password recovery" and
"admin-initiated password reset" items are dropped; replaced by session revocation and
suspension (phase 5).

## 2026-12-05 — Agents: Google + email allowlist (`AGENT_EMAILS`)
Simplest secure start. Moves to a `team_members` table with roles in phase 5.

## 2026-12-05 — Dev login behind `DEV_LOGIN`
Lets the app be built and tested before a Google client exists. Refused on https.

## 2026-12-05 — Contact page replaced by Chat page
The business is support; chat is the contact channel. No contact form.

## 2026-12-05 — Business: Lucy Queen Zone, gaming support
No brand assets existed; we designed a crown mark + wordmark. Site copy is draft until the
owner provides real details.

## 2026-12-05 — WebSocket library: `coder/websocket`
Small, maintained, context-aware. Native `WebSocket` on the client (no socket library).

## 2026-12-05 — Same-origin API via proxy
`/api` proxied by Vite in dev and Traefik in production → first-party cookies, no CORS,
CSRF via Origin check.

## 2026-12-05 — Dev PostgreSQL on port 5434
5432 is used by a local PostgreSQL on the dev machine.

## 2026-12-05 — bun workspaces monorepo
User preference. `apps/*`, `packages/*` (packages created only when code is shared).

## 2026-12-05 — Website first, then backend + auth + chat as one slice
The website depended only on Mino. Auth and chat are built together because chat is useless
without identity.

## 2026-12-05 — Mino stays an independent service
Audit: Mino is a self-contained Go CMS with a REST API. Sharing its DB would couple us to its
JSONB internals; merging it is an unneeded rewrite. See [MINO_AUDIT.md](MINO_AUDIT.md).

## 2026-12-05 — Modular monolith
One Go backend with modules; no microservices, Redis, queues or Kubernetes until needed.

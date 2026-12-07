# Decision log

Newest first. Each entry: decision, why, consequences. Add one for every significant choice.

## 2026-12-07 — Visitors: counted by our own API, country from the time zone
Owner's request: see how many people visit the website, from where, and whether customers text
from the website or the app. The website reports page views to our API instead of a third-party
analytics service: no new dependency or cookie, and the data stays in our database.
- **Visitor = a random id in the browser's `localStorage`**, never linked to an account. Hashing
  the IP address instead would merge people who share one on mobile networks.
- **Country from the browser's time zone**, not an IP lookup: no database to license and update,
  no IP address stored with a visit. Consequence: an estimate; travellers can count as home.
- **Website or app is stored on each customer message** (`messages.sent_from`, from `X-Client`).
  Older messages stay unknown rather than guessed.
- **Migration 0018**: 0014–0017 are taken on the mobile branch. Migrations are tracked per
  number, so either branch can be merged and applied first.

[api/visitors-v1.md](api/visitors-v1.md)

## 2026-12-06 — Admin reads game names from Mino (server function)
The Live page's Game field suggests the website's games (owner's request). Game names live
only in Mino, so the admin app gets the same **read-only** Mino token as the website
(`apps/admin/.env`, server function `src/lib/games.functions.ts`, never `VITE_`; checked not
in `dist/client`). Names only, cached 5 min, last good list on failure. No new dependency.
Without the token the field still suggests games already used in wins.

## 2026-12-06 — Motion everywhere: GSAP on the website, CSS in the apps
Owner asked for animation on every page, admin included. The website pages share the GSAP
system through `<PageMotion>` in the root layout. The chat and the agent inbox are tools used
all day, so they get short CSS motion in the shared theme instead (state feedback, no scroll
choreography); the admin gains no dependency. GSAP set-up waits for each page to hydrate:
lazy route chunks hydrate after the layout, and early DOM writes caused a hydration mismatch.

## 2026-12-06 — GSAP + Lenis for website motion
Owner asked for the smooth scroll animation of their Nexora redesign on the home page (hero
unchanged). CSS alone can't do word-by-word masked headings, batched staggers, scrubbed
parallax or cursor-driven motion with one shared timing system, and Nexora's proven code is
GSAP-based. Added `gsap` (free incl. SplitText/ScrollTrigger since 3.13), `@gsap/react` and
`lenis` to `apps/web` only. Consequences: ~60 kB gzip more JS on the website; motion lives in `apps/web/src/lib/motion/`; Lenis is off on `/chat`, on touch and
for reduced motion. Rules in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md#motion).

## 2026-12-06 — Gallery photos can be limited to selected customers
Owner's request: per photo (owner chose per photo over per category), "all customers" or a
list of customers picked in the inbox. Filtered in SQL for lists, counts and the image
itself, so a hidden photo is indistinguishable from a missing one. No customer groups/labels
yet; if they come, a label audience can be added next to the list. [api/gallery-v1.md](api/gallery-v1.md)

## 2026-12-06 — Chat history retention: one team-wide limit, in the inbox
Owner's request: delete old chat text and files automatically, the same limit for every
customer. Settings page in the inbox (no server access needed), off by default, 3/6/12/24
months, hourly job in the API next to the stale-upload sweep (no new infrastructure). Only
messages and their files are deleted. Any agent can change it until phase-5 roles exist, so
turning it on or shortening it needs the period typed to confirm, and who/when is shown.
[api/settings-v1.md](api/settings-v1.md)

## 2026-12-06 — Visual identity rebuilt around the owner's logo
Owner supplied the "Lucy's Queen Zone" badge and asked for the whole platform to match it.
The lime "gaming-tech" look is replaced by a plum / crown-gold / queen-magenta / cream system
([DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)). Website and agent inbox share it (one token file).
The badge is used as-is (only cut to its circle) from `public/brand/` in both apps; the original
is kept at `docs/brand/logo-original.png`. Header wordmark reads "LUCY'S / Queen Zone" to match
the logo, while the site name from Mino still says "Lucy Queen Zone"; the owner should pick one.

## 2026-12-06 — Display font: Bricolage Grotesque (replaces Space Grotesk)
New dependency `@fontsource-variable/bricolage-grotesque` (web + admin), owner approved. Space
Grotesk read generic next to the logo's chunky lettering; Bricolage at 700–800 is heavy and
characterful, self-hosted, open licence (OFL), ~77 KB latin (opsz axis). Space Grotesk removed.

## 2026-12-05 — Gallery photos are uploaded from the agent inbox, not Mino
Owner's choice. Photos only (no text), in categories the team names and edits. The attachment
pipeline already sniffs types, strips metadata and stores files (disk / Spaces), and agents
already work in the inbox; Mino's content model is undecided and integrating it is phase 7.
Consequences: gallery data lives in our database (`gallery_*`, migration 0005); originals are
served (no thumbnails yet — add resizing if pages get heavy). Revisit when Mino is connected.

## 2026-12-05 — Message sound synthesized with Web Audio
Owner's request (sound like Messenger / Business Suite). A two-note chime is generated in the
browser, so there's no audio file to license and no dependency. Browsers block audio until the
user interacts with the page, so the first chime after a fresh load needs one click/key press.

## 2026-12-05 — Attachments on local disk now, DigitalOcean Spaces ready behind one interface
Owner's request: Spaces isn't set up yet, so uploads go to local disk (`STORAGE=disk`,
`UPLOAD_DIR`), with a Spaces store already written for later (`STORAGE=spaces` + `SPACES_*`).
`internal/storage.Store` (Put / Open / Delete) has both implementations. The Spaces one is the
S3 API with AWS Signature V4 on the standard library — no SDK dependency for three calls; the
signer is tested against AWS's published example and the store against a fake S3 server, but
**not yet against a real bucket** (do that when the bucket exists).
Files are never served from storage directly: every download goes through
`GET /api/attachments/{id}`, authorized by the session cookie, so no signed URLs are needed and
switching stores changes nothing for clients. This replaces the earlier "signed URLs ≤ 5 min"
plan in SECURITY.md. Consequences: the API streams file bytes (fine at this scale); in Docker
`/data` must be a persistent volume while on disk. No thumbnails yet — images are shown scaled.

## 2026-12-05 — The agent inbox no longer closes conversations; Unread tab instead of Closed
Owner's request. The Close/Reopen button, the `e` shortcut and the Closed tab are removed; the
tabs are All · Unread · Unassigned · Mine. Every view now lists open and closed conversations
(older closed ones would otherwise be unreachable). The close/reopen endpoints stay in the API
for compatibility but nothing calls them. In Unread, the conversation being read stays listed
until the agent moves on, so it doesn't vanish under the cursor.

## 2026-12-05 — Agent inbox signs in with email + password (one shared agent login, for now)
Owner's request: the agent inbox should not use Google for now. The API gets one agent login
from `AGENT_LOGIN_EMAIL` / `AGENT_LOGIN_PASSWORD` (`POST /api/auth/password`); the inbox shows
only that form. No new dependency: the password lives in the API's environment (like the Google
client secret) and is compared in constant time; attempts are rate-limited per IP.
Consequences: one shared credential, no per-agent passwords, no reset flow; change it by
editing `.env` and restarting. On https the password must be at least 12 characters. Customers
keep Google only. Next step when there are several agents: per-agent hashed passwords in the
database (needs a migration and a hashing decision).

## 2026-12-05 — Website sign-in is Google only; dev sign-in only in the agent inbox
The customer site must never show developer tools. "Continue with Google" is always the main
action (shown as unavailable if the server has no Google client). Agents get a separate link
(the inbox); its developer sign-in is collapsed and compiled out of production builds.
Consequence: testing the customer side locally needs a Google OAuth client.

## 2026-12-05 — Phase 3 scope: complete chat end to end (Business Suite model)
Agent dashboard `apps/admin` + shared `packages/chat-core` / `packages/chat-ui`. Pulled forward
from phase 4: typing, seen receipts, unread counts, support presence, emoji picker, chat
launcher. Shared team inbox (team-level read state), auto-assign on first reply, auto-reopen on
customer message. Admin dev server on `127.0.0.1:3001` so its cookies are separate from the
website's `localhost:3000`. Attachments/images remain next (need a storage decision).
Contract: [api/agent-v1.md](api/agent-v1.md).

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

## 2026-12-06 — All website copy from Mino, no code fallback
Owner's request. `apps/web/src/content/site.ts` is gone; its draft copy became the Mino seed
(`scripts/cms/seed.json`). One root loader fetches every page type (30 s server cache,
last-good on failure). With no content at all the site shows "could not be loaded" rather than
stale code copy, so there is only one source of truth. Content types are kept as files
(`scripts/cms/content-types.json` + `setup.ts`) so production Mino can be set up the same way.
Stays in code: nav labels, logo artwork, system/error messages, chat controls.

## 2026-12-06 — Mino runs natively in dev, in a `mino` schema of the dev database
Docker networking is broken on the dev machine (kernel 7.0), so the Docker Mino on :1337 is
unreachable. `scripts/mino-dev.sh` (`bun run dev:mino`) builds Mino from its repo into `.mino/`
(git-ignored) and runs it on **127.0.0.1:1338** with `search_path=mino` in the API's dev
database, because the `lqz` role cannot create databases. Mino's tables stay separate from
ours (own schema, own `schema_migrations`). Production keeps the plan: Mino as its own service
with its own database. No new dependencies.

## 2026-12-06 — Rules page content from Mino, plain text
First page backed by Mino (owner's request). Collection type `rule` (title, details, position),
read server-side with a read-only token, Zod-validated, last-good fallback. Long Text instead
of Rich Text so the website never renders CMS HTML. Contract: [api/cms-v1.md](api/cms-v1.md).
Vite loads only `MINO_*` from `apps/web/.env` into `process.env` for server functions.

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

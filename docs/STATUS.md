# Status — handoff

**Read this first when resuming work.** Update it at the end of every working session.

_Last updated: 2026-12-05 (night)_

## Where we are

| Phase | State |
|---|---|
| 0 Mino audit | ✅ done |
| 1 Customer website | ✅ Home, About, Chat entry; draft copy; logo designed by us |
| 2 Backend + Google sign-in + chat | 🟡 built, tested, verified end to end locally — see open items |
| 3+ | ⬜ not started |

Feature-level status: [FEATURES.md](FEATURES.md).

## What exists

- `apps/web` — TanStack Start site + `/chat` (Messenger-style, outbox, catch-up, notifications).
  52 unit tests.
- `apps/api` — Go chat API (Google OIDC, dev login, sessions, conversations, messages,
  WebSocket hub, reliability). Unit + integration tests on real PostgreSQL, race detector.
- `compose.yaml` — dev PostgreSQL on **127.0.0.1:5434**.
- Docs: plan, architecture, realtime, data model, security, testing, operations, decisions,
  UI specs, API contract, one file per phase.

## Verified on 2026-12-05 (real API + web via proxy)

Delivery ~10 ms both ways · retry with same `clientId` returns the same message, one event ·
`after` catch-up exact · cross-origin POST 403 · customer on agent endpoint 403 · browser test
desktop + mobile: sign in, send, live agent reply, focus kept, no overflow.

## Open items (next steps, in order)

Current focus (owner's request): **the website**.

1. Push to GitHub once the remote is added (`git remote add origin <url>`).
2. **Google OAuth client** — owner creates it (steps in `apps/api/README.md`); then test real sign-in.
3. Close sockets when a session expires (only logout does today).
4. Browser-check failed-message Retry/Delete and real system notifications; real phone keyboard test.
5. Decide Enter-to-send on mobile (currently sends).
6. Then **phase 3 — agent inbox** ([phases/03-agent-inbox.md](phases/03-agent-inbox.md)).

## Changed 2026-12-05 — gallery (photos by category)

- Owner's request. Agents manage it in the inbox (**Gallery** rail item): create / rename /
  reorder / delete categories (names are the team's, none built in), upload photos (several at
  once, drag and drop, per-file progress), move a photo to another category, delete (with
  confirmation). Customers see it at **`/chat/gallery`**, in the chat sidebar (and an icon in
  the chat header on phones): category tabs, photo grid, full-size viewer (←/→, Esc).
- **Signed-in only** (owner): not in the public header/footer; reading needs a session
  (anonymous → 401), same Google sign-in as the chat. Uploaded from the inbox, not Mino
  (DECISIONS.md).
- API: [api/gallery-v1.md](api/gallery-v1.md), migration **0005**, `internal/gallery`; reuses the
  attachment pipeline (type sniffing, metadata stripping, disk/Spaces store). New error code
  `conflict` (duplicate category name).
- Shared: `ConfirmDialog` (first confirmation dialog), new icons; the chat's sign-in gate is now
  `components/chat/ChatGate.tsx` (used by `/chat` and `/chat/gallery`).
- Tests: Go integration (categories CRUD/order/conflicts, upload validation/size/type, paging,
  file caching, move/delete incl. files, auth for every endpoint), schema tests. Checked in
  Chrome with sample photos (admin + customer, desktop + phone, viewer, confirm dialog).
- **Restart the API** (`bun run dev:all`) for migration 0005 and the new endpoints.
- Not yet: thumbnails (originals are served — add resizing if pages get heavy).

## Changed 2026-12-05 — customer chat uses the inbox layout

- `/chat` now mirrors the agent inbox (owner's request, for consistency): rail with labelled
  items (Home / About / Chat, account at the bottom) · thread · details panel (≥1280; drawer
  below). Site header and footer are hidden on `/chat`; phones get back buttons instead.
  Sound / notifications / sign out moved from the chat header into the details panel.
- Both rails now show a label under each icon. Shared: `@lqz/chat-ui/Rail`, `Drawer` (moved
  from admin), `.pane-scroll`.
- Checked in Chrome at 1440 / 1024 / 375 with sample data (thread, drawer, signed-out frame);
  no overflow. Not yet checked with the real API (WebSocket, real sign-in).

## Changed 2026-12-05 — agent dashboard (stats)

- New rail item **Dashboard** (`/dashboard` in the inbox app; a chart icon in the mobile list
  header). Who texted us today / this week (from Monday) / this month, each vs the same point of
  the previous period; new customers; messages in / replies sent; waiting for a reply now (with
  the longest wait); unread / unassigned links; 30-day daily chart; busiest hours; median first
  reply time; team activity this week. Polls every 60 s; table view under each chart.
- API: `GET /api/agent/stats?tz=` ([api/stats-v1.md](api/stats-v1.md)), computed on read;
  migration **0004** adds `messages (created_at)`; `time/tzdata` embedded for zone validation.
- Tests: Go integration (numbers with fixed timestamps across day/week/month, previous period,
  waits, daily/hourly buckets in Asia/Kathmandu, agents; access + tz validation), schema and
  helper unit tests. Visually checked at 1440 / 1024 / 375 with sample data (no overflow).
- **Restart the API** (`bun run dev:all`) to pick up the new endpoint and migration.

## Changed 2026-12-05 (night) — attachments, inbox tabs

- **Photos and files in chat** (both sides): paperclip / paste / drag & drop, upload progress,
  inline images and download cards. Contract: [api/attachments-v1.md](api/attachments-v1.md);
  migration **0003**. Stored on **local disk** (`UPLOAD_DIR`, default `apps/api/data/uploads`,
  git-ignored). The **DigitalOcean Spaces** store is written (`STORAGE=spaces` + `SPACES_*`
  in `.env.example`) but untested against a real bucket — try it once the bucket exists.
- **Agent inbox:** Close/Reopen button, `e` shortcut and Closed tab removed; tabs are now
  All · Unread · Unassigned · Mine, and every view includes formerly closed conversations.
- **Green dot when a player is online** in the inbox list, thread header (“Online”) and
  customer panel (which now shows Online/Offline instead of Open/Closed).
- **Message sound** on both sides (Messenger style), with an on/off switch.
- **Customers never see agent names:** the API sends `SUPPORT_NAME` (env, default
  “Lucy Queen Zone”) instead; the chat header shows it too.
- **`/chat` is full page** (site header only, no side column or footer).
- **Nicknames and notes** ([api/notes-v1.md](api/notes-v1.md), migration **0006**): agents set a
  nickname and a private team note in the customer panel; customers write a “Note for the
  team” in the chat's details panel, which agents see read-only.
- **Scam alert** (migration **0007**, [api/notes-v1.md](api/notes-v1.md)): “Mark as scammer” with
  an optional reason; flagged customers show in red with a SCAM badge across the inbox.
- **Gallery text** (migration **0008**): agents add an optional caption to each photo; customers
  see it under the photo and in the viewer.
- **Gallery link** (migration **0009**): each photo can also have one link: text customers see +
  the http(s) address it opens (new tab, `nofollow`). Edited in the same “Add text or link” form.
- **Profile picture** (migration **0010**, [api/profile-v1.md](api/profile-v1.md)): customers
  (account menu / chat details) and agents (account menu) can change or remove their picture.
  Cropped to a 256 px square in the browser; an upload survives Google re-login; removing it
  falls back to the Google picture. Customers still never see agents' pictures.
  Integration tests written (`avatars_test.go`) but **not run yet**: the dev DB on :5434 hung
  for host connections in the session; run `cd apps/api && make test`.
- **Mobile chat header/composer**: tap the customer to open details; icon-only Notes/Assignee on
  phones; composer keeps emoji inside the input and hides the keyboard hint on phones.
- Restart `bun run dev:all` to pick up the new API (migration 0003 runs at startup).
- Not yet checked in a real browser: drag & drop, paste and upload progress (unit + API
  integration tests and a live API smoke test pass).

## Changed 2026-12-05 (late)

- **Agent inbox sign-in is email + password only** (one shared login from `AGENT_LOGIN_EMAIL` /
  `AGENT_LOGIN_PASSWORD`, see DECISIONS). Customers still use Google only.
- `bun run dev:all` starts API + website + inbox (`scripts/dev-all.sh`).
- **Dev machine:** Docker networking stopped working after the kernel 7.0 upgrade (host can't
  reach any container). Workaround in use: the API's local `.env` points at the native
  PostgreSQL 16 on **5432** (role/db `lqz`); `TEST_DATABASE_URL` can use it too. Switch back to
  5434 once Docker works (boot kernel 6.18 or a fixed kernel/Docker).
- Google OAuth client is now set; it still needs both redirect URIs registered in Google Cloud.

## Waiting on the owner

- Real content: which games, top-up options, prices, payment methods, business details
  (owner will provide later; business = game top-ups).
- Real contact/social channels (none are shown until provided).
- Agent email addresses for `AGENT_EMAILS`.
- Mino content model (phase 7).
- Domain name (phase 8).

## Local notes

- Dev DB contains test users/messages from E2E runs (`e2e-*@example.com`, `ui-*@example.com`,
  `agent@example.com`). Safe to wipe: `docker compose down -v` (deletes all dev data).
- Mino runs separately in Docker on :1337 (its own repo).

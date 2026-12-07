# Status — handoff

**Read this first when resuming work.** Update it at the end of every working session.

_Last updated: 2026-12-07_

## Where we are

| Phase | State |
|---|---|
| 0 Mino audit | ✅ done |
| 1 Customer website | ✅ Home, About, Chat entry; draft copy; logo designed by us |
| 2 Backend + Google sign-in + chat | 🟡 built, tested, verified end to end locally — see open items |
| 3+ | ⬜ not started (except below) |
| 7 CMS (Mino) | 🟡 Rules page from Mino |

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

## Changed 2026-12-07 — visitors page (owner's request)

- Inbox: new rail item **Visitors** (phones: account menu) → `/visitors`, last 7 / 30 / 90 days:
  visitors, new visitors, page views, countries, devices, browsers, systems, sources, top pages,
  and whether customers text from the website or the app.
- Website: reports each page shown to `POST /api/visits` with a random browser id.
- Contract [api/visitors-v1.md](api/visitors-v1.md); migration **0018** (`page_views`,
  `messages.sent_from`). 0014–0017 are on the mobile branch. **Restart the API** to apply it.
- Visits count from deployment; earlier messages show as unknown (website or app).
- Branch `feature/visitor-stats`, from `master`.
- **Checks:** Go tests on PostgreSQL 17 with the race detector; tests, typecheck, lint for web,
  admin, chat-core, chat-ui; web and admin builds. Real browser against a throwaway stack: visits
  recorded (bot ignored, query string dropped), page at 1280 and 390 px, period switch, menus.
  App messages were simulated with the `X-Client` header, not sent from a phone.
- **Already failing on `master`, not from this:** `TestGalleryAudience`, `TestChatRetention`
  (both fixed on the mobile branch).
- **Found, not fixed:** the **Dashboard** can't load in Chrome with Nepal's (or India's) time
  zone when PostgreSQL is the `postgres:17` image: Chrome sends the old name `Asia/Katmandu`,
  which that image doesn't know (422). Visitors avoids it by computing days in Go.

## Changed 2026-12-06 — live wins banner (owner's request)

- Inbox: new rail item **Live** (phones: account menu): add a win (player, game, amount, free
  text; the Player field suggests matching customer names; the Game field suggests the website's games from Mino, then games used before), list of the newest 100, delete
  with confirmation. **Settings → Live wins banner** switch, off by default.
- Website: when on and there is at least one win, a scrolling "Live wins" strip above the
  header on every page except /chat (newest 20, pauses on hover/focus, still + scrollable with
  reduced motion). Refreshes every minute.
- Contract [api/live-wins-v1.md](api/live-wins-v1.md); migration **0013**
  (`live_wins`, `app_settings.live_wins_banner`). Public `GET /api/live-wins` never includes
  who added a win.
- Tests: `apps/api/internal/server/livewins_test.go` (off by default, add/clean, public
  payload, validation, 401/403, delete/404), chat-core schema test, web ticker helper test.
  Typecheck, lint, tests and builds pass for chat-core, chat-ui, admin and web; `go vet` passes.
- **Not yet run**: the Go integration tests (5434 does not answer here; run with
  `TEST_DATABASE_URL=<native db url> make test`). **Restart the API** to apply 0013.
- **Admin needs `apps/admin/.env`** with the same `MINO_URL` / `MINO_SITE` / `MINO_TOKEN` as
  the website for game suggestions (see `apps/admin/.env.example`); restart `dev:admin`.
- Not checked in a browser yet. No real wins are entered by us (owner/agents add them).
- Also today: home steps have a dotted wave connecting the reel numbers (lg screens).

## Changed 2026-12-06 — motion on every page, admin included

- Website: `<PageMotion>` (root layout) + `usePageMotion()` per page runs the GSAP reveals on
  Home, About, Rules & Games, 404 and the footer. Header hides on scroll down / returns on
  scroll up, rolling nav labels, light sweep on gold buttons, game circles pop, rule switch
  settles in, launcher rises in.
- Apps (chat + inbox): CSS motion in `packages/chat-ui/src/theme.css` — view switches, staggered
  lists, unread badge pops, gold tab on the selected conversation, dashboard bars grow and
  figures count up (`CountUp`, tested), banner slides, scam alert ring, menus pop, rail icons lift.
- Checked in headless Chrome: website pages (scroll, header, client navigation, no hydration
  errors) and the inbox, conversation, dashboard and gallery signed in as the dev agent.
- Rules in DESIGN_SYSTEM.md → Motion.

## Changed 2026-12-06 — home page motion (from the Nexora redesign)

- GSAP + Lenis on the website (decision logged). `apps/web/src/lib/motion/`: shared timings,
  `useScrollReveal`, `usePointerMotion`, `useReels`; `components/SmoothScroll.tsx` (not on /chat).
- Home below the hero: label slide + gold rule, word-rise headings, staggered paragraphs/steps,
  reels roll in and spin on hover, update line draws, closing band wipes open with parallax,
  bulbs light on arrival, magnetic button with one gold sheen, cursor spotlight. Hero unchanged.
- Checked in headless Chrome (1440 / 390, reduced motion, client navigation): no errors.
- Next: other pages (About, Rules) can reuse the same attributes if the owner wants.

## Changed 2026-12-06 — gallery audience + chat history retention

- **Gallery: who sees each photo** (owner's request). Lock/eye chip on every photo in the
  inbox Gallery → dialog: "All customers" or "Only selected customers" (search by name or
  email, up to 200). Hidden photos are left out of lists, counts and the image URL (404) for
  everyone else. New `GET /api/agent/customers?q=` picker. Migration **0011**.
- **Settings page** (new inbox rail item; phones: account menu): "Delete old chat history" —
  Keep forever (default) / 3 / 6 months / 1 / 2 years, one limit for all chats. Turning it on or
  shortening it needs the period typed to confirm. Hourly job deletes messages and their
  files. Migration **0012**. Contract: [api/settings-v1.md](api/settings-v1.md).
- Tests: `apps/api/internal/server/settings_test.go` (audience visibility for customer A/B/agent,
  validation, picker search, retention purge incl. files), schema + retention helper tests.
  Frontend typecheck/tests/lint/build pass; Go builds and `go vet` passes.
- **Not yet run**: the Go integration tests: `localhost:5434` (Docker) hangs on this machine
  and the API's `.env` points at the native PostgreSQL on 5432. Run them with
  `TEST_DATABASE_URL=<native db url> make test`.
- **Restart the API** (`bun run dev:api`) to apply migrations 0011–0012 and the new routes.
- Not checked in a browser yet: the audience dialog and the Settings page.
- Open: when phase-5 roles exist, restrict the retention setting to owner/admin. With Spaces
  versioning, add a lifecycle rule (OPERATIONS.md).

## Changed 2026-12-06 — new visual identity from the owner's logo

- Owner supplied the **Lucy's Queen Zone** badge; website, chat and agent inbox are restyled to
  it. Plum surfaces, crown-gold actions, queen-magenta links/focus, cream text, Bricolage
  Grotesque headings, pill buttons. Rules: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
- Badge files in `apps/web/public/brand/` and `apps/admin/public/brand/` (favicons, touch icon,
  notification icon); original in `docs/brand/`. Shared `BrandBadge` component replaces the old
  crown mark in header, chat rail, inbox and sign-in screens; the support avatar is the badge.
- Home: badge hero, slot-reel step numbers, marquee-light closing band. Removed the HUD
  details (corner ticks, `[ 01 ]` labels, numbered nav). `.ticks` → `.frame`, `.dot-grid` → `.velvet`.
- Checked in headless Chrome (1440 / 390): home, about, rules & games, chat sign-in, 404, inbox
  sign-in. Typecheck, tests, biome and production builds pass for web, admin and chat-ui.
- **Not yet checked by eye**: signed-in chat thread and the inbox/dashboard/gallery behind login.
- **Owner decision**: the wordmark says "Lucy's Queen Zone" (as on the logo); the site name in
  Mino says "Lucy Queen Zone". Pick one.

## Changed 2026-12-06 — Rules & Games page

- `/rules` is now **Rules & Games** (nav label too). No tabs (owner's request): one page
  with an index row under the heading ("[A] Our games 15 ↓", "[B] House rules 03 ↓", anchor
  links to `#games` / `#rules`), then the games section, then the rules browser.
- Games are **circles**: round cover in a dashed ring with a number badge, name below;
  3 / 4 / 5 per row; circles pop in one after another; on hover the ring turns gold (was lime) and spins
  slowly, the cover zooms and glows (gold since the logo redesign). Motion off with reduced-motion.
- Mino: new collection **Game** (name, picture, short text, position) and tab texts on the
  Rules & Games page type. `scripts/cms/setup.ts` now also fills newly added fields on
  existing single types.
- **The 15 games are SAMPLES** (owner's request, to be replaced): made-up names (Neon Reef …
  Royal Ace) and abstract covers generated by us — no real game names or art. Replace them
  in Mino → Content → Game.
- Tests: `src/lib/cms/games.test.ts`. Checked in headless Chrome at 1440 and 390 wide.

## Changed 2026-12-06 — Rules page: titles list + one open rule

- `/rules` now shows the rule titles on the left (a sideways-scrolling row on phones) and the
  chosen rule on the right; the first rule (position 1, the cashout policy) is open by default.
  The choice is in the URL (`/rules?rule=2`), so a rule can be linked; invalid numbers fall
  back to the first. Owner's first three rules are in Mino (cashout, event bonus, freeplay).

## Changed 2026-12-06 — all website copy from Mino

- Owner's request: **every text on the customer site now comes from Mino** (site name,
  tagline, home, about, rules, gallery and chat texts, how-it-works steps, values, updates,
  chat notes, contact channels). `apps/web/src/content/site.ts` is deleted; its draft copy was
  moved into Mino as the starting content. Model: [api/cms-v1.md](api/cms-v1.md).
- Loaded once in the root route (`getSiteContent`), read with `useSite()`; 30 s server cache;
  last good content if Mino fails; if never loaded, a "could not be loaded" page.
- `scripts/cms/setup.ts` creates/updates the 12 content types and seeds empty ones (used
  for this dev Mino; use it for production too). Never overwrites content.
- **The website now needs `apps/web/.env`** (MINO_URL/SITE/TOKEN) — without it every page
  shows "could not be loaded". Restart `bun dev` after creating it.
- Still in code: nav labels, logo wordmark, error messages, chat controls; `CHAT_TITLE` and the
  notification fallback title in `packages/chat-core` (shared with the inbox) still say
  "Lucy Queen Zone".
- Checked with a production build + real Mino: all pages, titles, 404, Mino-down page; Mino
  code absent from `dist/client`.

## Changed 2026-12-06 — Rules page from Mino

- **`/rules`** on the customer site (owner's request): numbered rules written by the team in
  Mino, with rule count and "Updated" date; honest empty state ("not published yet") and a
  "could not be loaded" state. In the header/footer/mobile nav and the chat rail (new
  `RulesIcon`). Contract: [api/cms-v1.md](api/cms-v1.md). No rules text is written by us.
- **Mino now runs natively** (Docker networking is broken): `bun run dev:mino` →
  http://127.0.0.1:1338/admin. Site **`lqz`**, collection type **Rule** (title, details,
  position), read-only token "Website (dev)". Tables in the `mino` schema of the dev DB.
  Admin login is in `.mino/admin-credentials.txt` (git-ignored) — change the password.
- **Website needs `apps/web/.env`** with `MINO_URL`, `MINO_SITE`, `MINO_TOKEN`
  (`apps/web/.env.example`), then restart `bun dev`. Without it `/rules` shows "could not be
  loaded".
- Tests: `apps/web/src/lib/cms/rules.test.ts` (config, paragraphs, order, Mino errors,
  last-good fallback). Checked with a production build + real Mino: empty state, list with
  two temporary test rules (deleted), unavailable state; token code absent from `dist/client`.
- Next: owner writes and publishes the rules in Mino; decide the rest of the content model.

## Changed 2026-12-06 — customer reply alerts on every page, louder sound

- Owner's request: a team reply should alert the customer whatever page they're on.
  `apps/web/src/components/ChatAlerts.tsx` (mounted in `__root`, off on `/chat*`) keeps a
  socket for a signed-in customer and, per team message, plays the chime and shows a system
  notification (click → `/chat`), and refreshes the launcher's unread badge.
- Customer chime is louder (`CHIME_GAIN_LOUD` 0.5, slightly longer tail) and plays for every
  team message, even on `/chat` while looking. Agent inbox unchanged (soft, only when away).
- `/chat` now also notifies when the window is unfocused (not only a hidden tab).
- Side effect: agents see a customer as online while they browse any page of the site.
- Still needs: permission granted once from the chat panel; a click/keypress on the page
  before sound can play (browser autoplay rule); a real-browser check.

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
- Mino: the Docker one on :1337 is unreachable while Docker networking is broken; use
  `bun run dev:mino` (native, :1338; background log in `.mino/mino.log`).

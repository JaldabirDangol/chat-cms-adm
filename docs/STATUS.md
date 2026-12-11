# Status — handoff

**Read this first when resuming work.** Update it at the end of every working session.

_Last updated: 2026-12-11_

## Where we are

| Phase | State |
|---|---|
| 0 Mino audit | ✅ done |
| 1 Customer website | ✅ Home, About, Chat entry; draft copy; logo designed by us |
| 2 Backend + Google sign-in + chat | 🟡 built, tested, verified end to end locally — see open items |
| 3+ | ⬜ not started (except below) |
| 7 CMS (Mino) | 🟡 Rules page from Mino |
| 9 Mobile apps | 🟡 plan agreed; steps 1–10 built; alerts in both apps; push (step 11) built for Android, **waiting for the owner's Firebase project**; next: device check of both apps, polish (12). iOS is paused (owner, 2026-12-07) |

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
3. ~~Close sockets when a session expires~~ done 2026-12-06 (mobile step 4).
4. Browser-check failed-message Retry/Delete and real system notifications; real phone keyboard test.
5. Decide Enter-to-send on mobile (currently sends).
6. Then **phase 3 — agent inbox** ([phases/03-agent-inbox.md](phases/03-agent-inbox.md)).

## Branches (2026-12-07)

- One folder, `chat-cms-site`; the `chat-cms-site-web` worktree was removed (owner).
- `mobile` was merged into **`master`** (fast-forward): master has the website, inbox, both apps
  and the full API. Work on `master`; `mobile` is kept but not needed.

## Changed 2026-12-11 — unread count on the app icon (owner's request)

- Both apps show the unread count on the app icon, like other messaging apps. Team app:
  conversations with unread customer messages (the Unread tab count). Customer app: unread team
  messages. Each push carries the number (`badge`, new query `CountPushBadge`); while the app
  runs it sets the number itself (`alerts.setBadge`), and clears it on sign-out.
- Checked: Go tests (race, with DB), chat-core/mobile-kit/both apps tests + typecheck. **Not run
  on a phone.** Reading on another device doesn't lower a closed phone's number until the app is
  opened or the next push arrives.

## Changed 2026-12-11 — forced update from Mino (owner's request)

- Mino's **App downloads** has *oldest version allowed* for each app (`customerMinVersion`,
  `teamMinVersion`). The API reads it (new `internal/appversion`, 1-minute cache, last good on
  failure), takes the higher of it and env `MOBILE_MIN_VERSION_*`, and ignores a value above the
  uploaded APK version. `/api/app/config` also returns the customer APK link.
- Customer app update screen: **Download update** button. Team app: points to the inbox Download page.
- **To switch on:** run `bun scripts/cms/setup.ts --no-seed` against Mino (adds the two fields),
  and give the API `MINO_URL`, `MINO_SITE`, `MINO_TOKEN` (deploy/compose.yaml does; Dokploy by hand).
- Checked: Go tests (race), chat-core 182, mobile 37, team update tests, typecheck. **Not run on a
  device or against a real Mino.**

## Changed 2026-12-10 — Dokploy builds (owner's request)

- All three images (web, admin, **api**) now build from the repo root, so each Dokploy app uses
  Build Path `apps/<app>`, Docker File `Dockerfile`, Docker Context Path `.`
  ([OPERATIONS.md](OPERATIONS.md)). API image checked locally; compose, CI and `make docker` updated.

## Changed 2026-12-09 — one-command test server (owner's request)

- `deploy/`: `cp .env.example .env && docker compose up -d --build` runs PostgreSQL, API, website,
  inbox, Mino and Caddy (routes `/api` + WebSocket to the API). Guide: [deploy/README.md](../deploy/README.md).
- Checked locally: all images build, all services healthy, website/inbox/Mino served, agent
  password sign-in and WebSocket upgrade through the proxy. **Not yet run on AWS**; Google
  sign-in for customers needs the domain + https setup.

## Changed 2026-12-09 — payout tag and Cashout (owner's request)

- Players save a **payout tag** (name + optional image) from the website's profile menu and a new
  **Tag** button in the chat header. Agents see it in the customer panel and on each cashout.
- Agents get a **Cashout** tab in the web inbox (rail + phone menu, pending badge): add a player
  with an amount and note, **Clear** it, see *Cleared* history. One pending cashout per player.
  Also controls in the customer panel. Contract: [api/cashout-v1.md](api/cashout-v1.md); migration 0022.
- Checked: Go tests (race), 181 chat-core / 22 chat-ui / 36 admin / 49 web unit tests, typecheck,
  admin build. **Not clicked through in a browser.**
- **Follow-up (same day, owner):** players can keep **up to 5 tags** (migration 0023); tag editor
  redesigned (cards + image drop area with preview); both phone apps got the feature (customer
  app: Account card + chat-header Tag button; team app: Cashout chip beside Unread/Unassigned,
  tags + cashout on the customer sheet); web inbox **Dashboard and Visitors are one page with
  tabs** (rail/phone menu lose the Visitors item).
- **Not checked on a device/emulator** (mobile) or in a browser. Open question: show a currency?
  (none stated, so none is shown.)

## Changed 2026-12-08 — SEO, sitemap, app downloads, Resend (owner's request)

- **SEO** (website): every public page has its title, Mino description, canonical link, Open Graph
  and Twitter card (share image `public/brand/share-1200x630.png`: the badge on plum, made from
  `badge-720.webp`); JSON-LD on Home; chat and gallery `noindex`. `/robots.txt` and
  `/sitemap.xml` (server routes). Helpers in `apps/web/src/lib/seo/` with tests. Checked on the
  dev server. **Production must set `SITE_URL`** ([OPERATIONS.md](OPERATIONS.md) "Website
  address, search and app downloads").
- **App downloads**: website page `/download` (install steps, version, size), **Download** always in the header and footer menus (owner; the page says when no app is uploaded yet); agent inbox **Download** page (rail; phones: account menu) with both apps on every site, only for signed-in agents (the inbox server checks the session with the API, `API_URL`, default http://localhost:8080). The APKs are
  **uploaded in Mino** → *App downloads* (owner's choice, instead of GitHub Releases); Mino keeps
  them on DigitalOcean Spaces in production. The website offers only the customer app (never the
  team app, on any site); the team app is in the agent inbox only. Page redesigned 2026-12-08
  (owner: "looks AI generated"): one hero with the download, three plain install lines, and a phone
  showing the real app icon and the real notification title format. **Uploaded** in the dev Mino
  (both 1.0.0, via `setup.ts --apks`); website `/download` checked.
  - **Mino changed** (`~/jaldabir/work-repo/mino`, owner's request): `.apk` uploads are stored as
    `.apk` with `application/vnd.android.package-archive` (they were turned into `.zip`), and
    served with that type from local storage. Test in `internal/media/service_test.go`; all Mino
    tests pass. Not committed in Mino.
  - **To do (owner):** restart Mino; run `bun scripts/cms/setup.ts --no-seed` to create the type;
    set `MINO_UPLOAD_MAX_MB` above the APK size (default 25); upload the APKs.
- **APKs built** (owner's request, 2026-12-08): `scripts/build-apk.sh` + config plugin
  `scripts/expo/withReleaseBuild.js` (release signing from `~/.lqz-keys`, optional plain http
  for test builds). Real signing keys created in `~/.lqz-keys` — **the owner must back them up**.
  `dist/apk/lqz-customer-1.0.0.apk` and `lqz-team-1.0.0.apk` (37 MB each, arm64) are **Wi-Fi test
  builds** against this laptop (`http://192.168.1.71`): not for customers; rebuild against the
  real https addresses after phase 8. Signatures and manifests checked; **not installed or run
  on a phone yet**. Not uploaded to Mino yet (Mino needs a restart and the setup script, see
  OPERATIONS "Website address, search and app downloads"). `scripts/mino-dev.sh` now allows
  200 MB uploads.
- **Resend**: steps in [OPERATIONS.md](OPERATIONS.md) "Email to quiet players → With Resend". No
  code change; waiting for the owner's domain and key.

## Changed 2026-12-08 — team app: Visitors on the Dashboard, hidden vault (owner's request)

- **Visitors** (team app): the Dashboard tab has a **Chats | Visitors** switch at the top
  (owner's choice: rather than a row in More). Same numbers as the web inbox's Visitors page,
  7 / 30 / 90 days, pull to refresh, 60 s polling while shown. No API change. Two different
  controls so the levels aren't confused (owner's request): **Chats | Visitors** are page tabs
  joined to the header (gold text + underline, `ui/TopTabs.tsx`); the period is a small grey
  "Last [7|30|90] days" picker inside Visitors (`ui/PeriodPicker.tsx`). The visitors helpers
  (`countryName`, `deviceName`, `share`) moved from the admin to `@lqz/chat-core/chat/visitors`;
  the Dashboard's chart pieces moved to `apps/mobile-admin/src/dashboard/parts.tsx`.
- **Vault** (team app, contract [vault-v1](api/vault-v1.md), migration **0021**, package `vault`):
  hold the **Inbox** title for 3 seconds → PIN dialog → shared team notes. Owner's choices: shared
  with the team on the server (not this phone only), its own PIN (not the phone's lock), the Inbox
  title as the trigger. The first agent to open it creates the PIN; **PIN** in the vault's header
  changes it. Leaving the screen or the app going to the background locks it.
  - Not encryption: the PIN hides the notes, the database holds them as text. The owner asked
    for no warning about this on the vault screen.
  - Forgotten PIN: only the reset in [OPERATIONS.md](OPERATIONS.md) "Vault PIN", which deletes
    every note. No reset in the app (any agent could otherwise wipe notes they can't read).
  - Not in the web inbox; not in Export.
- Tests: Go `server/vault_test.go` (agents only, PIN format, first PIN, stored as a hash, notes
  CRUD + limits, token per session, lock, change PIN ends other tokens, sign-out, 5 wrong PINs →
  429 with Retry-After, token expiry); chat-core `api/vault.test.ts`; team app
  `vault/vaultToken.test.ts`. Go vet + all Go tests, chat-core, admin (tests, typecheck, lint,
  build), team app (tests, typecheck, lint), customer app typecheck: pass.
- **Restart the API** after pulling (migration 0021). The team app needs no rebuild (no new
  native modules).
- **Not checked:** either screen on an emulator or the phone (the 3-second hold, the PIN
  keyboard, the 90-day chart's width). Run the team app and try both before relying on them.

## Changed 2026-12-07 — message quiet players, Export page (owner's request)

- **Quiet players → reach out** (web inbox and team app): tick players quiet for **15+ days**,
  choose **Chat message** or **Email**, write once with `{name}`, send to up to 50. Each player at
  most once every 15 days per channel; unsubscribed players are never emailed. **Saved messages**
  shared by the team. The quiet periods are now 7 / **15** / 30 / 60 / 90.
  Contract [outreach-v1](api/outreach-v1.md), migration **0020**, packages `outreach`, `mail`.
- **Email is off** until the owner sets up an SMTP provider and domain records
  ([OPERATIONS.md](OPERATIONS.md) "Email to quiet players"). Chat outreach works without it.
- **Export** page (web inbox rail, not on phones): dashboard, visitors and customers as CSV.
  Contract [export-v1](api/export-v1.md), package `export`.
- Tests: Go `server/outreach_test.go` (chat rules, cooldown, email queue, retries, permanent
  failures, unsubscribe pages, templates, customer CSV), `mail` (message format, header
  injection, SMTP against a local test server, TLS refusal), `export`, `config`; chat-core
  `outreach.test.ts`; admin `exportCsv.test.ts`. All workspaces: typecheck, tests, lint pass;
  admin build OK.
- Write first, pick later: **Write message / Write email** is available as soon as a channel is
  chosen; the draft stays while players are ticked (owner's request).
- **Push, Messenger style** (owner's request): one notification per chat listing every unread
  message (newest 6, oldest first, "+N earlier messages" above), title "Ana · 3 new messages";
  it updates in place. API only (`push.ListPushUnread`, [push-v1](api/push-v1.md)); no app rebuild.
  Push confirmed working on the real phone with the team app (Firebase project set up, team app only
  so far; the customer app still needs `com.lqz.customer` added in Firebase).
- Dev test data: `make -C apps/api seed-quiet` adds 8 fake `@quiet.example.com` customers, quiet
  3–95 days (`apps/api/scripts/seed-quiet-players.sql`; removal command in the file).
- **Restart the API** after pulling (migration 0020). The team app needs no rebuild
  (no new native modules).
- **Not checked:** the Quiet page and Export page in a browser; the team app screens on the phone;
  a real email provider.

## Changed 2026-12-07 — player pictures in live wins, note in the chat header (owner's request)

- **Live wins**: a win added for a customer picked from the suggestions stores who it is
  (migration **0019**; 0018 is the visitors page on `master`); the customer app shows their
  picture, otherwise a letter. Only signed-in people get pictures ([live-wins-v1](api/live-wins-v1.md)).
  Wins added before have no link. **Restart the API** after pulling this: the older one refuses
  the new `customerId` field when a win is added.
- **Note** (customer app): button in the chat header, as on the website, and a card on Account;
  both open the same sheet. The owner chose neutral words ("Keep a note") without "The team can
  read this"; the team still sees the note, so the texts must not call it private. The website
  keeps its old wording.
- **Rules** (customer app): a list of cards, one open at a time, instead of a second row of chips
  under the tabs. Seen on the real phone.
- Go tests (incl. `TestLiveWinPicture`) and all package tests pass; pictures and note checked on the emulator.
  **Not checked:** the web inbox form in a browser; pictures and note on the real phone.

## Changed 2026-12-07 — apps catch up with the web (owner's request)

- **Files in a chat open** (both apps): tap downloads the file to the app's private cache and
  opens it in another app; says so when no app can. Cleared at sign-out (`FileCard`, `openFile`
  in the kit). Uses `expo-file-system`, which Expo already ships: no rebuild needed.
- **Live wins in the customer app**: a list next to Rules and Games, not the website's strip.
- **Team app**: Quiet players (More), and the chat history limit can be changed in Settings with
  the web's typed confirmation. `quiet` and `retention` helpers moved to chat-core.
- Checked on the emulator with a throwaway API: PDF in both apps; text (the app chooser) and zip
  (no app) in the customer app; wins on, off and long texts; quiet 7 / 30 / 90 days; limit on,
  longer, off. The pictures in the wins list came from a stand-in for the website.
- **Not checked:** these on the real phone.
- **Dev machine:** `expo-file-system` was linked by hand in the two apps and the kit (same
  `bun install` problem as below).

## Changed 2026-12-07 — both Android apps tested on an emulator, and polished

- Run on an Android 16 emulator at the phone's size, against a throwaway API and database with
  made-up customers (debug builds).
- **Fixed:**
  - Team sign-in, the customer panel and the customer's Account: the keyboard covered the fields
    (`useKeyboardHeight` in the kit for native sheets).
  - A screen opened while the API is unreachable now loads by itself once it is back
    (`unreachableRetryInterval`, every 10 s); before, it needed "Try again".
  - Photos in a chat open full screen; before, a tap did nothing.
  - Inbox: the online dot sits on the picture, "Unassigned" is no longer cut off.
  - All tab labels show; no gap between composer and keyboard; list warning gone.
- **Checked:** customer: sign-in (developer), chat both ways, offline queue across a restart, photo
  sending, alerts and their tap, gallery, delete account. Team: password sign-in, inbox views, both
  swipes, reply, alert tap, customer panel (opens), dashboard, category + photo upload, adding a win,
  settings and devices (open), PIN lock. Main screens of both at 1.5x text.
- **Second round, same day (Mino running):**
  - Gallery: swipe between photos full screen, with a counter; more load on the way
    (`PhotoPager` in the kit, also for several photos in one chat message; replaces `ImageViewer`).
  - Games: the website's dashed gold ring, turning and glowing on its own because a phone has no
    hover; still with reduced motion (`GameCircle`).
  - Fixed: category/tab buttons were squeezed and cut above a long list (owner's screenshot);
    disabled buttons looked enabled; dialogs with a text field sat under the keyboard; the two
    picture buttons on Account.
  - Checked on the emulator: Rules & Games, customer note, profile picture, file and camera
    sending, inbox search, assigning, nickname, team note, scam mark.
  - Checked on the real phone (customer app, looking only): Games, Gallery and swiping.
- **Not checked:** finishing a Google sign-in (the button reaches Google's page), the team app's
  fixes on the real phone, signing out a device, forced update, TalkBack, release builds, a real
  Firebase push.
## Changed 2026-12-07 — visitors page (owner's request)

- Inbox: new rail item **Visitors** (phones: account menu) → `/visitors`, last 7 / 30 / 90 days:
  visitors, new visitors, page views, countries, devices, browsers, systems, sources, top pages,
  and whether customers text from the website or the app.
- Website: reports each page shown to `POST /api/visits` with a random browser id.
- Contract [api/visitors-v1.md](api/visitors-v1.md); migration **0018** (`page_views`,
  `messages.sent_from`). 0014–0017 are on the mobile branch. **Restart the API** to apply it.
- Visits count from deployment; earlier messages show as unknown (website or app).
- Built on `master`, merged into the `mobile` branch.
- **Checks:** Go tests on PostgreSQL 17 with the race detector; tests, typecheck, lint for web,
  admin, chat-core, chat-ui; web and admin builds. Real browser against a throwaway stack: visits
  recorded (bot ignored, query string dropped), page at 1280 and 390 px, period switch, menus.
  App messages were simulated with the `X-Client` header, not sent from a phone.
- **Fixed:** the **Dashboard** couldn't load in Chrome with Nepal's (or India's) time zone when
  PostgreSQL is the `postgres:17` image: Chrome sends the old name `Asia/Katmandu`, which that
  image doesn't know (422). Both pages now compute local days and hours in Go.

## Changed 2026-12-07 — push notifications (step 11, Android) and team app alerts

- **Push** (contract [api/push-v1.md](api/push-v1.md)): migration `0017_push.sql`, `internal/push`
  (queue worker + Firebase HTTP v1 client, no new Go dependency), `POST /api/me/push-device` and
  `/delete`. Off until `FCM_CREDENTIALS_FILE` is set.
- **Owner must do:** create the Firebase project, steps in
  [OPERATIONS.md](OPERATIONS.md) "Push notifications". Then restart the API and rebuild both apps.
- **Team app alerts:** chime + buzz in the open conversation, a notification elsewhere, tap opens
  the conversation, cleared when anyone on the team reads it; switches in More → Settings.
  Permission is asked once, right after signing in.
- `AlertSettings` moved from `apps/mobile` to `@lqz/mobile-kit/alerts`; both apps use it.
- `app.config.js` in both apps adds `google-services.json` when the file exists (git-ignored).
  `bun run android:mobile` now runs prebuild first, so it picks up app config changes.
- Tests: Go `internal/push`, `internal/server/push_test.go` (registration, burst, read within the
  delay, sign-out, account deletion, retry, dead token); kit `decide.test.ts`.
- **Not checked:** a real push through Firebase (no project yet), and anything of this on the phone.
- **Not built:** web push for the website and inbox, email fallback, quiet hours (Android's Do Not
  Disturb covers phones).
- **Dev machine:** `bun install` (1.3.9) hung while linking. `bun.lock` is correct; the links of
  `expo-audio` and `expo-notifications` in `apps/mobile-admin/node_modules` were made by hand.

## Changed 2026-12-07 — mobile step 10 (team app) and customer app alerts

- **Customer app alerts** (`@lqz/mobile-kit/alerts`, `apps/mobile/src/alerts.ts`): chime + buzz
  in the open chat; a system notification on another tab or in the background, tap opens Chat;
  Sound and Notifications switches on Account.
  - Checked on an Android 16 emulator against a throwaway API: permission asked only after the
    first message; audio and vibration in the chat; notification in the background and on
    another tab; tap opens the chat; opening Chat clears it; sound off uses the silent channel;
    force-closed = nothing. **Not checked:** by ear on the real phone, the phone's silent mode,
    how long Android keeps the app running, the "blocked in phone settings" state.
- The customer app's Expo placeholder icons were replaced with the owner's logo.
- **Team app** (`apps/mobile-admin`, `bun run dev:team`, Metro 8082): sign-in, app lock, inbox
  with swipes, conversation, customer panel, dashboard, gallery uploads, live wins, settings,
  devices. Details in DECISIONS.md.
  - On the phone only sign-in and the four tabs were seen. **Not checked there:** replies,
    attachments, swipes, uploads, live wins, devices, app lock, forced update. Its Maestro flows
    are written, not run.
  - Later: move the code copied from `apps/admin` and `apps/mobile` into the shared packages.
- Web/admin images and CI know the new workspace; CI also checks both apps.
- Go tests all pass, including `quiet_test.go` and migrations 0015/0016 (run in a container next
  to the database, without the race detector).

## Changed 2026-12-06 — admin: Quiet players

- Owner's request: a rail item showing players who haven't texted us for 7 days, 30 days, etc.
- Admin **Quiet** (moon icon) → `/quiet?days=7|14|30|60|90` (default 7; phones: account menu).
  Lists customers whose **own** last message is older than the period (our replies don't
  count; customers who never wrote aren't listed), most recently quiet first, with the total,
  online dot, last-message date and an **Open chat** link. Paged ("Show more", 30 a page).
- API: `GET /api/agent/customers/quiet` (contract in `docs/api/agent-v1.md`); queries
  `ListQuietCustomers` / `CountQuietCustomers` in `chat.sql`; service `chat/quiet.go`. No
  migration (lateral `max(created_at)` per conversation over the existing index).
- Caveat: chat retention deletes old messages, so with a 3-month limit the 90-day list misses
  players whose every message was deleted.
- Tests: `internal/server/quiet_test.go` (periods, agent replies ignored, paging, validation,
  403/401) — **not run yet**: from this session the Go tests couldn't reach the dev DB (port
  5434 resets the connection; `docker exec psql` works). Run `cd apps/api && make test`. The
  two queries were checked by hand in a rolled-back transaction (expected rows). Admin helper
  tests (`lib/quiet.test.ts`) and chat-core schema test pass; admin typecheck/lint/build OK.
  Not yet checked in a browser.

## Changed 2026-12-06 — mobile step 8: the customer app (`apps/mobile`)

- **Screens** (Expo Router, `apps/mobile/src/app`): sign-in, Chat, Gallery, Rules & Games,
  Account, plus a forced-update screen. Signed-in and signed-out screens are separated with
  `Stack.Protected`.
- **Sign-in:** Google via the handoff (PKCE from expo-crypto, `openAuthSessionAsync`, exchange).
  - Developer sign-in (dashed box) appears only in dev builds when the API runs with
    `DEV_LOGIN=true`.
  - Team (agent) accounts are refused: the app says to use the team app and revokes that
    token.
  - **To test locally:** sign in with any email that is *not* an agent (not in `AGENT_EMAILS`
    or the agent login).
- **Session:** the token and the last known user live in SecureStore. Any 401 signs out
  locally. Signing out revokes the session on the server and deletes that user's queued
  messages from the phone.
- **Chat:** chat-core's `useThread`, `useOutbox` and `useRealtime` on the kit's thread and
  composer.
  - Sending (shown at once), offline queue (expo-sqlite key-value store, chosen instead of
    MMKV; see DECISIONS), retry/delete, catch-up, typing, read receipts, presence.
  - Attachments: photo, camera or file; resized, upload progress, send blocked until uploads
    finish.
- **Gallery:** read-only, category chips, infinite grid, full-screen viewer.
- **Rules & Games:** from the website's `/content/*.json`.
- **Account:** picture, note for the team, sign out, delete account (same text as the
  website).
- **Every request and the socket** send `X-Client: lqz-mobile/<version> (<platform>)`.
- **Config:** `EXPO_PUBLIC_API_URL` (default `http://localhost:8080`) and
  `EXPO_PUBLIC_SITE_URL` (default `http://localhost:3000`).
- **Kit additions:** `ui` (`Button`, `StateView`, `ConfirmDialog`, `ConnectionBanner`), version
  compare, the `X-Client` header, avatars loaded with the bearer header.
- **Dependencies** are in DECISIONS.md. The only change to an existing `bun.lock` line is
  top-level `react-is` (needed by expo-router); web and admin versions are unchanged.
- **Tests:** mobile 33 (new), mobile-kit 105, chat-core 141, chat-ui 20, tokens 6, web 30,
  admin 37. All typechecks and root lint pass.
- **Bundle:** the Android bundle compiles (4.3 MB Hermes) with one copy of each package. The
  debug app is rebuilt and installed on the phone.
- **Maestro flows** are written (`apps/mobile/.maestro/`) but **not run**: Maestro isn't
  installed.
- **Checked on the phone:** only the sign-in screen (CMS text, badge).
- **Not yet checked on the phone:** sign-in through to chat, the outbox and offline queue,
  attachments, gallery, rules, account, delete, the forced-update screen, the keyboard with
  the composer.
- `scripts/dev-mobile.sh` now also reverses port 1338: the game images are absolute Mino URLs.
- **Recommended chat-core changes** (not done yet):
  - Mobile auth endpoints (`mobileExchange`, `devLogin` returning the token, `getAppConfig`);
    the app defines these itself in `src/auth/api.ts`.
  - Put `useDocumentVisible` behind the platform layer.
  - Move `formatBytes`, `fitImage`, `precheckFile` and `typingLabel` into chat-core.
- **Dev machine:** the database was unreachable from the host because **NordVPN's firewall
  and kill switch** block Docker's `172.x` networks. Fix (owner's choice):
  `nordvpn allowlist add subnet 172.16.0.0/12`.

## Changed 2026-12-06 — mobile steps 5 and 9 (phone sign-in, account deletion, team login, devices)

- **Step 5, phone Google sign-in** (contract `docs/api/chat-v1.md` auth table):
  - `GET /api/auth/google/start?app=mobile&challenge=<S256>` runs the normal Google flow
    through the website's callback (no new Google client).
  - The callback sets no cookie. It stores a single-use 60 s handoff code (migration
    `0015_auth_handoffs.sql`, hashed, bound to the PKCE challenge) and redirects to
    `lqzone://auth?code=…` (`?error=1` on failure).
  - `POST /api/auth/mobile/exchange {code, verifier, deviceName}` → `{token, user}`, a mobile
    session. The token is returned in the body only, never as a cookie.
  - The code is used up by the first attempt, right or wrong. Rate limit: 10 / min per IP.
- **Dev sign-in for the apps:** dev-login accepts `"client": "mobile"` → `{user, token}`, no
  cookie. Only when `DEV_LOGIN=true`. Needed because Google isn't configured locally.
- **`GET /api/app/config`** → `{minVersion: {customer, team}}`, from
  `MOBILE_MIN_VERSION_CUSTOMER` / `MOBILE_MIN_VERSION_TEAM` (default `0.0.0`, validated `x.y.z`).
- **Account deletion** (`POST /api/me/delete {confirm: true}`, customers only; owner default
  "delete"): one transaction removes the customer's conversation, all its messages (both
  sides), attachments, unsent uploads, profile picture, notes, sessions and the user. Files
  are deleted from storage after the commit, every device is signed out, sockets close, and
  agents get the new `conversation.deleted` event.
  - Code: `internal/account/` (new package, kept out of `chat`).
  - The inbox drops the conversation live (`deleteConversation` in admin's `inboxCache.ts`,
    `removeConversation` in chat-core).
  - The website's chat details panel has "Delete account", under Sign out, with a
    confirmation that states what is deleted (`apps/web/src/components/chat/DeleteAccount.tsx`).
- **Step 9, team-app login:** `POST /api/auth/password` with `"client": "mobile"` →
  `{user, token}`, no cookie, same checks and rate limit as the cookie login.
- **CSRF rule for apps:** a request with no session cookie and `X-Client: lqz-mobile/…`
  skips the Origin check. A foreign page can't add that header without a CORS preflight, and
  the API grants none. Requests that carry the cookie are always checked. Without this rule
  the team app's login got a 403, because native requests have no Origin.
- **Signed-in devices:** `GET /api/me/sessions` and `POST /api/me/sessions/{id}/revoke`
  (404 if the session isn't yours; sockets closed; revoking the current one clears the
  cookie).
  - The inbox Settings page has a "Signed-in devices" section with per-device sign-out
    (`apps/admin/src/components/Devices.tsx`).
- **Password change signs everyone out:** at start-up the API compares the agent login with a
  PBKDF2-SHA256 fingerprint (Go standard library, 600k iterations, random salt; migration
  `0016_agent_login_fingerprint.sql`).
  - If the email or password changed, or password login was turned off, every session of
    that login is revoked and its sockets closed.
  - The first start only stores the fingerprint. Google-signed agents and customers are not
    affected.
- **Fixed two existing test failures:**
  - `TestGalleryAudience`: a test bug; the reused struct kept `viewers`.
  - `TestChatRetention`: an API bug. `"12"` as a string now gives 422 as the contract says;
    it used to give 400.
- Tests: the API server package passes in full (static test binaries run inside the DB
  container's network, no race detector, because Docker port forwarding is still broken).
  - New Go tests: `bearer_test.go`, `mobile_test.go`, `devices_test.go`.
  - chat-core 141 tests, admin 37, web 30, mobile-kit 89. Typecheck and lint pass
    everywhere; web and admin production builds pass.
- The debug app was rebuilt and installed on the phone with the mobile-kit's native modules.
- **Running now:** step 8 (the customer app), by a separate agent, in `apps/mobile` and
  `packages/mobile-kit`.
- **Next:** step 10 (team app) once step 8 is in, then step 11 (push).

## Changed 2026-12-06 — mobile steps 4, 6, 7 (API bearer sessions, CMS JSON, mobile-kit)

- **Step 4, API bearer sessions** (contract: `docs/api/chat-v1.md` "Auth" + WebSocket):
  - `Authorization: Bearer <session token>` works on every endpoint and on `/api/ws`. It is the
    same `sessions` table and the same hashed token. A bad bearer token is 401, with no
    fallback to the cookie.
  - CSRF: a bearer-only request (no `lqz_session` cookie) skips the Origin check, on HTTP and on
    the WebSocket. A request with the cookie is always checked.
  - Migration `0014_session_client.sql`: `sessions.client` (`web` | `mobile`) and
    `device_name`. `Sessions.CreateMobile(ctx, userID, deviceName)` is ready for step 5. Mobile
    sessions slide (renewed on use, at most once a minute).
  - **Sockets now close (1008) when their session expires.** The server re-checks at expiry
    time, and a renewed mobile session keeps its socket. This was open item 3.
  - Code: `internal/auth/credentials.go` (new), `session.go`, `realtime/ws.go`,
    `server/server.go`. Tests: `internal/server/bearer_test.go` (8 tests).
- **Step 6, public CMS JSON** (`docs/api/cms-v1.md`): `/content/site.json`, `/content/rules.json`,
  `/content/games.json` as web server routes. The pages and the routes share one set of loaders
  (`apps/web/src/lib/cms/loaders.ts`), so there is one last-good copy. They return 200 +
  `Cache-Control: public, max-age=30`; 503 `{"status":"unavailable"}` + `no-store` when there
  is no content yet. Checked against the real local Mino. Web tests 26 → 30.
- **Step 7, `packages/mobile-kit`** (`@lqz/mobile-kit`): theme (from design-tokens), motion
  (springs, entrances, reduced motion), haptics map, `configureNativePlatform()` (chat-core
  platform for React Native: bearer header, NetInfo, AppState, RN WebSocket headers),
  `ChatThread` (Legend List) + `Composer` + bubbles, a sample thread for development, and the
  Metro helper (`apps/mobile/metro.config.js` now uses it).
  - `apps/mobile` opens a screen labelled "Development preview · sample data".
  - New dependencies are recorded in DECISIONS.md.
  - Kit tests: 89.
  - The Android bundle compiles (`expo export`) with one copy of React and of each native
    library.
  - **Not yet run on the phone:** new native modules, so run `bun run android:mobile` once.
- Recommended later (from step 7): move `formatBytes`, `fitImage` and `typingLabel` from
  chat-ui into chat-core (the kit copies them today).
- **Existing test failures (also on the last commit, not caused by this work):**
  `TestGalleryAudience` (decoding into a reused struct keeps the old `Viewers`) and
  `TestChatRetention` (`"12"` as a string now gives 400 `bad_request`, the test expects 422).
- **Dev machine: Docker's port forwarding stopped working** (host → `127.0.0.1:5434` and the
  container IP both time out; `make test` hangs). Workaround used for the API tests: build
  static test binaries (`CGO_ENABLED=0 go test -c -o <dir>/ ./...`) and run them in a container
  with `--network container:chat-cms-site-db-1` and
  `TEST_DATABASE_URL=postgres://lqz:lqz@localhost:5432/lqz?sslmode=disable`. No race detector in
  that mode; re-run `make test` once Docker networking works again (a Docker restart is the
  likely fix).
- Another session is working on the API at the same time (quiet-players list:
  `internal/chat/quiet.go`, `docs/api/agent-v1.md`). Step 5 waits for it, because it touches
  the same handler files.
- **Deploy preparation (phase 8, part of step 12b):** `apps/web/Dockerfile`, `apps/admin/Dockerfile`,
  root `.dockerignore`, `.github/workflows/ci.yml` (actionlint clean; not run on GitHub yet).
  Images built and checked from a container (pages, `/healthz`, static files, traversal 404,
  healthy, uid 1000). Images pin Bun 1.4.5 (1.3.9 crashes the production server, see
  DECISIONS). Still needed: domain, Dokploy services and routing, secrets, backups, uptime.
  Progress list in `phases/08-production.md`; images in `OPERATIONS.md`.
- **Next:** step 5 (phone sign-in handoff, `app/config`, account deletion). Then step 8 (the
  customer app) and step 9 (agent token login, device list).

## Changed 2026-12-06 — mobile apps: plan + step 1 (Expo spike on a real phone)

- Owner's decisions: **two Expo apps** (customer `apps/mobile`, team `apps/mobile-admin`),
  portfolio project to production standard, **not published to stores**, Android first, iOS
  later, everything connected; **localhost for now**. Full plan:
  [phases/09-mobile-plan.md](phases/09-mobile-plan.md); decision in DECISIONS.md.
- Branch **`mobile`** (was `mobile/step-1-spike`). `apps/mobile`: Expo SDK 58, React Native
  0.88, React 19.3.0 (exact, as Expo requires; web keeps 19.3.1). Spike screen imports
  `userSchema` and the `useTypingIndicators` hook from `@lqz/chat-core`.
- `apps/mobile/metro.config.js`: React, React Native, React Query and zod always resolve to
  the app's copy (chat-core has its own dev copies). Verified in the Android bundle's source
  map: one React (19.3.0), one zod. `expo-doctor` still lists chat-core's React 19.3.1 as a
  duplicate: expected, it is a test-only copy that never reaches the bundle.
- **Running on the owner's phone** (Oppo CPH2487, Android 16): both checks green. Debug build
  8 min the first time.
- New: `bun run android:mobile` (build + install the debug app; once, and after native
  changes) and `bun run dev:mobile` (`adb reverse` 8081/8080/3000/3001 + Metro).
- Dev machine: Android SDK in `~/Android/Sdk` (platform 36, build-tools 36, emulator + Play
  image as fallback), JDK 17 (`/usr/lib/jvm/java-17-openjdk-amd64`), env in `~/.zshrc`, udev
  rules from `android-sdk-platform-tools-common`.
- Unchanged and re-checked: typecheck + tests for web (26), admin (33), chat-core (103),
  chat-ui (20); root lint (now includes mobile). Web/admin dependency versions unchanged in
  `bun.lock`.
- **Step 2 done: `packages/design-tokens`** (`@lqz/design-tokens`): colors, fonts, radii,
  easing, durations, springs, distances, spacing as plain TS. `tokens.test.ts` reads
  `packages/chat-ui/src/theme.css` and fails if any shared color, radius, easing curve or
  font family differs (checked by changing one color: test fails, restored: passes). The web
  still uses theme.css; nothing there changed. The spike screen uses the tokens.
- Note: after adding a workspace package to the app, restart Metro with `--clear`.
- **Step 3 done: chat-core is portable.** New `packages/chat-core/src/platform.ts`: API address,
  credentials, auth headers, socket URL/creation, online/visible/focus signals, cross-tab
  sync, storage and UUIDs behind one `ChatPlatform`; **defaults = the old browser behaviour**
  (same-origin `/api`, cookie, `window`/`document` events, localStorage, crypto). `apiFetch`,
  uploads (now also take React Native's `{ uri, name, type }`), `useRealtime`, `useOutbox`
  and `OutboxStore` go through it; abort errors are recognised by name (Hermes has no
  DOMException). The apps will call `configurePlatform()` at startup (step 7).
- `portability.test.ts` fails if a shared module uses browser globals; web-only modules
  (sound, notifications, mark-read, and platform.ts itself) are listed there. Checked by
  planting `window.innerWidth` in typing.ts: test fails, removed: passes.
- Tests: chat-core 134 (103 before + 31 new), web 26, admin 33, chat-ui 20, tokens 6;
  typecheck all; web and admin production builds pass.
- **Next: step 4** (API bearer sessions + CSRF/WebSocket rules), then step 5 (phone sign-in). The app can't call the API until step 4: native requests have no
  `Origin`, so the API answers 403 today.

## Changed 2026-12-06 — glitch sweep (website + chat + inbox)

- Headless-Chrome sweep of every page at 390 / 820 / 1440 (signed out, signed-in customer,
  agent): console/page errors, sideways overflow, stuck-hidden reveals, broken images, tap
  targets, plus screenshots checked by eye.
- **Footer sometimes blank**: scroll reveals could miss their trigger and stay hidden. Now every
  trigger start is `clamp()`ed (fires at max scroll), triggers re-measure when the page height
  changes (ResizeObserver), and a safety net reveals anything on screen that is still hidden on
  scroll end / refresh / 1.5 s after build (`useScrollReveal.ts`). Stress-tested: reload at the
  bottom, back/forward, footer-link navigation, resizes — footer always visible.
- Inbox: view tabs wrap instead of cutting off "Mine" (tablet); customer panel status dot and
  "Team note" hint no longer squeezed; email link is a real tap target; dashboard "Today" card
  no longer a rounded box inside the square grid, `[ 01 ]` labels removed (design system);
  gallery hint no longer reads as a cut-off sentence.
- Home closing CTA redesigned (no bulb ring); slim scrollbars, hidden on touch screens; notes
  popover fits phones.
- Known dev-only noise: "WebSocket is closed before the connection is established" in the
  inbox comes from React StrictMode's double mount in dev; production opens one socket.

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

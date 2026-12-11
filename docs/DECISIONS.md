# Decision log

Newest first. Each entry: decision, why, consequences. Add one for every significant choice.

## 2026-12-09 — One-command test stack (`deploy/`) with Caddy in front
- Owner's request: upload the repo to one AWS server and run everything with `docker compose up`
  for testing. `deploy/compose.yaml` runs PostgreSQL, API, website, inbox, Mino and Caddy.
- **Caddy** (official `caddy:2` image, config only, no code dependency) does what Vite does in dev
  and Traefik in production: routes `/api` (incl. WebSocket) on each app's origin to the API, so
  cookies stay first-party. Chosen over Traefik for this because one small Caddyfile also gets
  https certificates by itself when a domain is given.
- Mino is built from its public GitHub repo (or a local folder) into its own `mino` database.
- Consequences: test only, not the production setup in OPERATIONS.md; uploads on Docker volumes.

## 2026-12-08 — Android APKs are uploaded in Mino, not attached to GitHub Releases
- Owner's request: whoever runs the site uploads a new app in the CMS they already use; the
  files end up on DigitalOcean Spaces (Mino's media storage). Replaces "APKs on GitHub Releases"
  in the mobile plan (§ Build / release) for the website's download page.
- Needed a small **Mino change** (owner asked for it, though Mino is otherwise read-only from
  here): `.apk` is stored as `.apk` with the Android type instead of `.zip`.
- Consequences: Mino's upload limit (`MINO_UPLOAD_MAX_MB`, default 25) must be raised above the
  APK size; the team app's APK sits in the same public media storage, unlisted, and is linked
  only from the agent inbox's Download page, never from the website (owner, 2026-12-08: "no team
  app on customer site").

## 2026-12-07 — Messaging quiet players: chat and email, 15-day rules
- Owner's request: from Quiet players, pick players and send a chat message or an email, on the
  web and in the team app. Contract: [api/outreach-v1.md](api/outreach-v1.md), migration 0020.
- **Rules live in the API**, not only the screens: only players quiet for **15+ days** (owner:
  "not 7 days"), each at most once every **15 days per channel** (our suggestion, so a player
  isn't messaged every time someone opens the page), at most 50 per send, every send recorded.
  The quiet list offers 15 instead of 14 so the cut-off is on screen; 14 is still accepted for
  apps installed before.
- **Email over SMTP with Go's standard library** (`net/smtp`), no new dependency and no vendor
  SDK: any provider works (SES, Postmark, Resend, Brevo…) and switching is a config change.
  TLS required except on localhost. Off until `SMTP_HOST` + `MAIL_FROM` are set; the screens
  then show email as unavailable instead of a button that fails.
- Emails are queued in `outreach` and sent by an in-process worker (like push), so a 50-player
  send returns at once and a provider outage is retried (5 attempts), not lost.
- Every email has an unsubscribe link and one-click `List-Unsubscribe` headers (Gmail/Yahoo bulk
  sender rules). The GET page only asks; the POST unsubscribes, so link scanners can't. The
  unsubscribe endpoint is exempt from the Origin check: it uses no cookie, the token is the secret.
- Chat outreach is an ordinary agent message (persisted in the same transaction as its record,
  then broadcast), so it reaches the website, the app and push like any reply. It skips the
  per-agent send rate limit; the outreach endpoint has its own (10 sends / minute).
- **Saved messages** (`message_templates`) are shared by the team, max 50; `{name}` is the only
  placeholder (nickname, else Google name).
- Not decided by us: which provider, the sender address and domain records (owner), and whether
  the provider's rules allow the content.

## 2026-12-07 — Export page: CSV, web inbox only
- Owner's request: download dashboard, visitors and customer data on a laptop; not in the team
  app for now. Contract: [api/export-v1.md](api/export-v1.md).
- Dashboard and visitors files are built in the browser from the JSON the inbox already loads, so
  they need no endpoint. The customer list needs one (`GET /api/agent/export/customers.csv`):
  it is every customer, not a page.
- CSV (not .xlsx): opens in Excel and Google Sheets, no library. UTF-8 with BOM for Excel,
  formula-looking cells prefixed with `'` (CSV injection).
- The customer file holds personal data, so each download is logged (agent, session, rows) and
  rate-limited. A proper audit log is still phase 5.

## 2026-12-07 — Opening chat files with expo-file-system
- `expo-file-system` (SDK 58) downloads with the bearer header and opens a file in an installed
  app (`File.preview`). It is already part of `expo`, so it is in the native builds; the apps and
  the kit now name it as a dependency. `expo-intent-launcher` / `expo-sharing` aren't needed.
- Files go to the private cache, one folder per attachment, and are deleted at sign-out.
- **Chat history limit on the phone:** the plan had it view only because it deletes data. The
  owner wants it in the app; it has the web's typed confirmation.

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

## 2026-12-07 — Push: Firebase directly, not Expo's push service
- The plan (§5.4) sent pushes through Expo. Expo's service needs a Firebase project **and** an
  Expo account, and message previews would pass through one more company. The API calls Firebase's
  HTTP v1 API itself: one signed JWT and one POST with the standard library, no new dependency.
- **The server doesn't check for live sockets** (the plan did). Android freezes a background app
  while its socket still looks open for up to a minute, so messages in that window would never be
  announced. Instead every push waits 3 s and is dropped if read; the app hides pushes while it is
  in front and leaves the background to push once registered.
- **Data-only messages**, shown by expo-notifications with the conversation id as the
  notification id, so pushed and local notifications replace and clear each other.
- **Queue in PostgreSQL** (`push_pending`, one row per phone and conversation), written with the
  message. The worker runs inside the API process: no extra service.
- Team app: `expo-notifications` and `expo-audio`, same versions as the customer app.
- `google-services.json` is git-ignored: it isn't a password, but it identifies the project.

## 2026-12-07 — Customer app alerts without push: local notifications and a chime
- **Local notifications first, push later.** While the app runs (also in the background until
  Android suspends it) its socket still delivers messages, so the app shows the notification
  itself: no Firebase, no account. A suspended or closed app gets nothing until push (step 11).
- Dependencies (SDK 58 versions, `expo install`): `expo-notifications` (notifications,
  channels, permission; push will use it too) and `expo-audio` (the chime inside the chat).
  `expo-audio`'s microphone permission and background playback service are switched off.
- Shared code in `@lqz/mobile-kit/alerts`, a separate entry so an app without these native
  modules still builds. The chime file has the website's two notes.
- One sound per message: chime + buzz in the open chat, a notification anywhere else. Android
  ties sound to the channel, so "sound off" uses a second, silent channel.
- Permission is asked once, after the first sent message (plan §7), never on launch.

## 2026-12-07 — Team app (mobile step 10): app lock, shared code, its one new dependency
Step 10 of [phases/09-mobile-plan.md](phases/09-mobile-plan.md), `apps/mobile-admin`
("LQZ Team", `com.lqz.team`, scheme `lqzteam`). Same libraries and versions as the customer
app, without `expo-web-browser` (no Google sign-in), plus:
- `expo-local-authentication` 58.0.3 (SDK 58 version, `expo install`): the app lock with the
  phone's biometrics or passcode (plan §5.7).
- `react-native-gesture-handler` (already pinned) is now used, for the inbox swipes.
Other choices:
- **The lock also applies on a cold start** with a stored session, not only after 5 minutes in
  the background: after the process ended, the app can't tell how long it was away. A phone
  without any screen lock gets an explanation and may continue, instead of being locked out.
- **The lock cover is its own window** (Android `Modal`, iOS `FullWindowOverlay`), because open
  sheets and dialogs would stay readable above a normal view.
- **No app-switcher preview** on Android 13+ (`setRecentsScreenshotEnabled(false)`, a small
  config plugin in the app), because Android takes the preview before JavaScript can cover the
  screen. Chosen over `FLAG_SECURE` (expo-screen-capture), which also blocks screenshots.
- **No "close" action**, in the swipes or the conversation: the web inbox dropped closing at the
  owner's request (agent-v1.md) and plan §8.3b has only assign and mark read.
- **Copied, not shared, for now:** the inbox cache and query keys, dashboard, live wins and link
  helpers (from `apps/admin`) and the attachment tray (from `apps/mobile`). They belong in
  chat-core and mobile-kit; moving them means changing the other apps, so it is a separate step.
- Both apps send `X-Client: lqz-mobile/…`; the team app adds `; team` in the brackets.
- Metro for the team app runs on 8082, so both apps can run on one phone.

## 2026-12-06 — Mobile sign-in, app CSRF rule, account deletion, devices (steps 5 and 9)
- **Phone Google sign-in = handoff code + PKCE** (`docs/api/chat-v1.md`), not native Google
  Sign-In. It reuses the website's Google client and callback (no new client IDs, no
  per-build signing fingerprints). The callback stores a hashed, single-use, 60 s code bound to
  the app's S256 challenge (migration 0015); the exchange returns the token in the body only.
  A stolen code is useless without the verifier and is used up by the first attempt, right or
  wrong. Native one-tap sign-in stays a later option; it would need JWKS signature checks.
- **Cookieless app requests carrying `X-Client: lqz-mobile/…` skip the Origin check.** Native
  requests have no Origin, so the apps' sign-in calls were rejected as cross-site. A foreign
  page can't add a custom header without a CORS preflight, which the API never grants.
  Requests with the session cookie are always checked. Both apps must send this header, so
  the team app's `X-Client` must also start with `lqz-mobile/`.
- **Dev sign-in for the apps** (`client: "mobile"` on dev-login): only with `DEV_LOGIN=true`,
  which the config already refuses on https. It exists because local dev has no Google client.
- **Account deletion deletes, it doesn't anonymise** (owner default, plan §10 Q2). Customers
  only: the shared agent account must not delete itself. One transaction, then files are
  deleted from storage after the commit (a failure there is logged; the rows are gone, so the
  files are unreachable). It lives in its own `internal/account` package. Agents get
  `conversation.deleted`.
- **Password change signs devices out** via a stored PBKDF2-SHA256 fingerprint
  (600k iterations, random salt; `crypto/pbkdf2` from Go's standard library, so no new
  dependency) compared at start-up (migration 0016). Not a plain hash, because the database
  would then reveal the password to an offline guess. The first start only stores the
  fingerprint, so the team isn't signed out when this ships.
- **`/api/app/config` minimum versions come from env** (`MOBILE_MIN_VERSION_*`), not a
  database setting: raising them is a deploy-time decision, made together with a release.
  *Superseded 2026-12-11, see below.*

## 2026-12-06 — Customer app (mobile step 8): navigation, storage, sign-in; its dependencies
Step 8 of [phases/09-mobile-plan.md](phases/09-mobile-plan.md). All added to `apps/mobile`
with `expo install`, at the versions Expo SDK 58 pins:
- `expo-router` 58.0.34 (+ its required peers `react-native-screens` 4.30.1, `expo-linking`
  58.0.17, `expo-constants` 58.0.16): file-based screens in `src/app`, native stack,
  `Stack.Protected` for signed-in / signed-out, native tabs (the plan's navigation choice).
  `expo-constants` also gives the app version for `X-Client` and the forced-update check.
- `expo-symbols` 58.0.5: icons of the native tab bar (Material Symbols on Android, SF Symbols on
  iOS later). Native tabs need it for `md` icons; it ships the Material Symbols font (about
  1 MB). Chosen over drawing PNG icon sets by hand.
- `expo-secure-store` 58.0.3: the session token (+ last known user) in the Android Keystore /
  iOS Keychain (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`), never in plain storage.
- `expo-web-browser` 58.1.0: Google sign-in in an auth session (Custom Tab / system sheet),
  returning to `lqzone://auth` (plan §5.2).
- `expo-sqlite` 58.0.18, **instead of MMKV** for the outbox: chat-core's `OutboxStore` needs a
  synchronous key-value store, and `expo-sqlite/kv-store` has one (`getItemSync`/`setItemSync`).
  MMKV isn't pinned by SDK 58 and needs a second native library (nitro-modules); one Expo
  module the SDK pins and upgrades with the app is less risk. The outbox is small, so speed is
  not a concern. The React Query cache is not persisted yet (polish step).
- `expo-image` 58.0.19: gallery, attachments and game pictures with disk cache, fade-in and the
  bearer header for private files.
- `expo-image-picker` 58.0.10, `expo-document-picker` 58.0.5, `expo-image-manipulator` 58.0.16:
  attach photos (library / camera) and files; photos above 2048 px are resized and HEIC becomes
  JPEG before upload (plan §6.3); profile pictures are cropped square and sent as 256 px JPEG
  like on the website. Camera permission text set in app.json; microphone blocked.
- `expo-system-ui` 58.0.7: applies `userInterfaceStyle: "dark"` and the plum root background on
  Android (without it Android ignores both: light system dialogs, white flashes).
- `react-native-gesture-handler` 3.3.0: not used by our code yet, but expo-router's drawer
  layout has it as a required peer, so without a direct dependency bun installed an unpinned
  3.5.1 that autolinking then compiled into the app. Pinning it to the SDK version keeps one
  known native copy (it is also the plan's gesture library for the polish step).
- `@tanstack/react-query` 5.108.5 as a direct dependency (the same version web and admin use;
  before, only the kit had it as a dev dependency).
Other choices: the app talks to the API with the bearer token only (fetch credentials
`omit`), sends `X-Client: lqz-mobile/<version> (<platform>)` on every request and the socket
(built in `@lqz/mobile-kit/platform`); any 401 signs out locally. Explicit sign-out and account
deletion also remove that user's queued outbox from the phone; a 401 keeps it for the same
person's next sign-in. Developer sign-in is compiled in only when `__DEV__` and shown only when
the API reports `devLogin`. Not added yet: keyboard-controller, expo-audio,
expo-notifications, Sentry (polish and push steps). The installed app must be rebuilt
(`bun run android:mobile`) because of the new native modules.

## 2026-12-06 — Web/admin images and CI (phase 8 preparation)
- **Images** (`apps/web/Dockerfile`, `apps/admin/Dockerfile`): built from the repo root and
  installed with `bun install --frozen-lockfile --filter <app>`, so only the app's workspace
  is installed. The server is bundled with `bun build --target=bun`, so the final image has
  no `node_modules`: 287 MB instead of 532 MB, most of it Bun itself. A small inline
  `Bun.serve` wrapper serves `dist/client` (hashed assets immutable), `/healthz`, and hands
  everything else to TanStack Start. This avoids adding nitro or a server adapter as a
  dependency. Every new workspace `package.json` must be added to the manifest `COPY` lines
  in both Dockerfiles (see OPERATIONS.md).
- **Runtime Bun is pinned to 1.4.5 in the images.** Bun 1.3.9 crashes when the production
  server imports `react-dom/server` ("Expected CommonJS module to have a function wrapper").
  Local dev doesn't see it because Vite renders on Node. CI and dev are still on 1.3.9:
  align them.
- `/healthz` on web and admin is a liveness check only; readiness stays the API's `/readyz`.
- **CI on GitHub Actions** (`.github/workflows/ci.yml`): JS tests, typecheck, lint and build
  per workspace; the API's `make test` against a `postgres:17` service, `make vet`, and
  `govulncheck` (via `go run …@latest`: a CI tool, not an app dependency); then all three
  images are built with buildx and the Actions cache, **not pushed**. Actions used: checkout,
  setup-bun, setup-go, setup-buildx, build-push. Read-only permissions, no secrets.

## 2026-12-06 — Mobile: bearer sessions; bearer-only requests skip the Origin checks
The apps send the same session token as `Authorization: Bearer` (same `sessions` table, which
gains `client` and `device_name`, migration 0014). A request with a bearer header and **no**
session cookie skips the CSRF Origin check and the WebSocket Origin check. Both attacks rely
on the browser attaching the cookie by itself; a browser never adds a bearer header by itself,
and the API answers no CORS preflight. Chosen over "allow a missing Origin only with a bearer"
(the plan's first idea) because React Native on Android sends its own Origin on WebSockets.
Consequences: the app must never also hold the cookie (step 5 returns the token in the body,
never `Set-Cookie`). A bad bearer token is 401 with no fallback to the cookie. Mobile sessions
slide (renewed on use); web sessions keep the absolute `SESSION_TTL`. Sockets are re-checked
when their session expires and closed with 1008 if it has ended.

## 2026-12-06 — Mobile: `@lqz/mobile-kit` holds the shared native code; its dependencies
Step 7 of [phases/09-mobile-plan.md](phases/09-mobile-plan.md). The customer and team apps
share one chat thread, composer, theme, motion, haptics and chat-core platform adapter in
`packages/mobile-kit`, so the two apps can't drift. Logic is kept in pure modules (rows,
composer rules, motion presets, haptic map, platform adapter with injected NetInfo/AppState/
WebSocket) tested with `bun test`; a portability test keeps DOM globals and web packages out
and React Native out of the pure modules. The Metro rules moved into the kit
(`@lqz/mobile-kit/metro`) so both apps use the same ones; they now also keep Reanimated,
worklets and safe-area to one copy and let workspace packages use the app's installed
(autolinked) native modules. Native libraries are **peer** dependencies of the kit (the app
installs them, so autolinking finds them) and dev dependencies at the app's exact versions
for typecheck. Added to `apps/mobile`, all at the versions Expo SDK 58 pins (`expo install`):
- `react-native-reanimated` 4.7.1 + `react-native-worklets` 0.13.0: UI-thread springs and
  entrances (§8); the plan's animation choice. Babel plugin is applied by babel-preset-expo.
- `@legendapp/list` 3.9.3: the chat list. Pure JS, built for chat (starts at the end,
  bottom-aligned without inverting, follows new messages, keeps position when older history
  loads). The plan's first choice; FlashList stays the alternative if it measures worse on
  the phone (step 12 polish pass).
- `expo-haptics` 58.0.8: the shared event → haptic map (§8.3).
- `@react-native-community/netinfo` 12.0.1: online/offline for the outbox and socket
  (chat-core's `isOnline`/`online`/`offline`).
- `expo-crypto` 58.0.9: message clientIds (Hermes has no `crypto.randomUUID`).
- `react-native-safe-area-context` 5.11.1: insets for the edge-to-edge header and composer
  (also required by Expo Router in step 8).
- `expo-font` 58.0.12 + `@expo-google-fonts/bricolage-grotesque` 0.4.1 and
  `@expo-google-fonts/inter` 0.4.2: the brand fonts as static weights (variable fonts are
  unreliable in React Native). Only the five faces used are imported (deep imports), about
  1.2 MB of font files.
Not added yet: keyboard-controller, gesture-handler, MMKV, SecureStore, expo-image (step 8,
with the screens that need them). The installed app must be rebuilt once
(`bun run android:mobile`) because of the new native modules.

## 2026-12-06 — chat-core gets a platform interface instead of separate web/mobile copies
The reliability code (API client, uploads, socket, outbox) must behave the same in the
browser and the apps, so it stays in one place. What differs (API address, cookie vs bearer
header, socket creation, online/foreground signals, storage, UUIDs) sits behind
`ChatPlatform` in `packages/chat-core/src/platform.ts`, whose defaults are exactly the old
browser code: web and admin need no change. The apps configure it once at startup. A
portability test keeps DOM globals out of shared modules. Chosen over splitting chat-core
into the five packages first suggested (types / validation / api-client / utils): the Zod
schemas already are the types and the validation, and splitting would churn every import
in web and admin for no gain.

## 2026-12-06 — Mobile: Metro pins React, React Native, React Query and zod to the app
bun installs are isolated, so `packages/chat-core` has its own dev copies of React (19.3.1,
same as web) for its tests, while Expo SDK 58 requires exactly React 19.3.0 in the app. Two
Reacts in one bundle fail with "Invalid hook call". `apps/mobile/metro.config.js` resolves
those four packages from the app for any file outside the app. Chosen over a root
`resolutions` pin, which would also move web's React. Checked in the bundle's source map.
`expo-doctor` keeps reporting the test-only copy as a duplicate; that warning is expected.

## 2026-12-06 — Mobile: two Expo apps, Android first, portfolio, everything deployed
Owner's decisions for phase 9: two React Native (Expo) apps in the monorepo, `apps/mobile`
for customers and `apps/mobile-admin` for the team, on the same Go API (bearer-token sessions
added next to cookies). Portfolio project built to production standard, **not published to
any store**; no real money involved. Android first (APKs from EAS on GitHub Releases), iOS
later. Everything (website, web inbox, both apps, API) runs live and connected on one
deployed backend, so phase 8 is done before the apps. Why Expo: reuses `@lqz/chat-core`
(TypeScript, Zod, React Query) and gives native motion and gestures. Plan, stack and
open questions: [phases/09-mobile-plan.md](phases/09-mobile-plan.md).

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

## 2026-12-11 — Forced update set in Mino (owner's request)
- The owner releases the apps by uploading APKs in Mino, so the oldest allowed version is set
  there too (`app-download.customerMinVersion` / `teamMinVersion`), not only in env: forcing an
  update no longer needs a redeploy. Replaces the 2026-12-06 "env only" decision.
- The API reads Mino itself (`internal/appversion`, standard library only, no new dependency)
  with the same read-only token kind as web/admin. Env `MOBILE_MIN_VERSION_*` stays as a floor
  for emergencies; the effective minimum is the higher of the two.
- Guard: a Mino minimum above that app's uploaded version (or not `x.y.z`) is ignored and
  logged, so nobody is forced to an update that doesn't exist. Mino down → last good values.
- Not the agent inbox: that would need a table, migration and permissions for two fields that
  belong beside the APK upload.
- The update screen gets a download button for the customer app only; the team APK link stays
  off public endpoints (owner, 2026-12-08), so the team app points to the inbox Download page.

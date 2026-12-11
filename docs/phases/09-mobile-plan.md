# Phase 9 — Mobile apps (customer + team): analysis and plan

Status: **plan agreed (owner decisions below and in DECISIONS.md, 2026-12-06). Steps 1–10
built (8 and 10 not yet checked end to end on the phone; customer app alerts while it runs
are done ahead of step 11), step 1b's script added** (branch `mobile`); see
STATUS.md. Additions made while building: dev sign-in for the apps (`client: "mobile"`), the
`X-Client` CSRF rule for cookieless app requests, `conversation.deleted` for the inbox, and
account deletion on the website. Scope summary: [09-mobile.md](09-mobile.md).

_Written 2026-12-06 from a read of the repository as it is today._

---

## 0. Short answer

**Two Expo apps (React Native, New Architecture) + Expo Router + Reanimated + TypeScript**
(owner's decision, 2026-12-06):

- **`apps/mobile`**, the customer app ("Lucy's Queen Zone"): chat, gallery, rules & games,
  live wins, account.
- **`apps/mobile-admin`**, the team app ("LQZ Team"): inbox, replies, customer panel,
  dashboard, gallery uploads, live wins.

**Owner decisions (2026-12-06):**

- **Portfolio project, production standard, not published** to the App Store or Play Store.
  No real money is involved.
- **Two apps**: one for customers, one for the team.
- **Android first; iOS later.** The code stays cross-platform (Expo), so iOS is a later build
  and test pass, not a rewrite (§6.6).
- **Everything deployed, connected and running**: website, web inbox, both Android apps and
  the API, all live on one production backend over HTTPS. A customer writing from the app
  shows up in the web inbox and the team app in real time, and the reverse. So phase 8
  (domain, HTTPS, deploy) comes **before** the apps, not after (§9).

Everything else (tests, security, offline reliability, crash reporting, CI, performance) is
held to the same bar as a store release (§6.7).

Both reuse `@lqz/chat-core` (API client, Zod schemas, chat and inbox logic) and a new
`@lqz/mobile-kit` (native components, motion, haptics, session storage, push registration).
The Go API stays the only backend; it gains a bearer-token session mode used by both apps. The
website and the web inbox keep working exactly as they do now.

**Why two apps and not one app with a role switch:** the customer app never ships agent
screens or agent API calls; each app has its own icon, name, deep-link scheme and release
schedule; and for a portfolio it shows two clearly different products (a consumer chat app
and a fast staff tool) built on one shared core.

Consequences of those decisions:

1. **Localhost first, deploy later** (owner, 2026-12-06). Development runs against the local
   API, website and inbox. The Android phone or emulator reaches the laptop through
   `adb reverse` (ports 3000, 3001 and 8080), so on the device `http://localhost:3000` *is*
   the laptop. Google sign-in therefore uses the **already registered**
   `http://localhost:3000/api/auth/google/callback`; no new Google setup is needed. The dev
   builds allow plain HTTP to localhost only. Phase 8 (domain, HTTPS) comes back before the
   release step.
2. **Real data and demo visitors share one system.** If the live system is also the public
   demo, anyone trying the team app's shared login sees every conversation in it. Either the
   live system holds only sample data (recommended for a portfolio), or the demo is a second
   deployment (§6.4).
3. **One shared agent login** (DECISIONS 2026-12-05) is kept for now. Every team phone signs
   in as the same user, so "Mine", "assigned to" and per-agent notifications can't tell people
   apart (§5.7).

---

## 1. Current architecture (what exists)

| Area | What's there | Notes for mobile |
|---|---|---|
| Repo | bun 1.3 workspaces (`apps/*`, `packages/*`), **isolated linker** (`configVersion: 1`; no hoisted root `node_modules/react`) | Metro has to resolve through isolated `node_modules` (§6.2) |
| `apps/web` | TanStack Start (React 19.2, Vite 8, Tailwind v4, GSAP, Lenis), SSR, `/chat`, `/chat/gallery`, `/rules`, Home, About | UI is DOM and Tailwind. Not reusable in React Native |
| `apps/admin` | TanStack Start agent inbox, dashboard, gallery, settings, live wins | The team app mirrors it on phones. Its logic is already in `chat-core` (`inbox.ts`, agent endpoints) |
| `apps/api` | Go 1.26, chi, pgx + sqlc, `coder/websocket`, 13 migrations, modular monolith (`auth`, `chat`, `realtime`, `gallery`, `avatars`, `storage`, `settings`, `livewins`, …) | The single backend for both apps. No duplication |
| `packages/chat-core` | `api/schemas.ts` (Zod, 456 lines), `api/endpoints.ts` (every endpoint, 704), `api/client.ts` (`apiFetch`), `realtime.ts` (socket + backoff), chat logic: outbox, inbox, timeline, receipts, typing, unread, messages; React Query keys | **This already is the shared types, validation and API-client package.** About 60% portable as is; the rest needs small adapters (§3) |
| `packages/chat-ui` | DOM React components (Composer, MessageList, Rail, Drawer, …) + `theme.css` (design tokens) | Web only. The token **values** are shareable |
| CMS | Mino (separate repo). `apps/web` reads it **server-side** with a secret token (`lib/cms/mino.ts`) | The app can't hold that token. It needs a public read path (§5.5) |
| Auth (customers) | Google OIDC code flow + PKCE, started at `/api/auth/google/start`, callback sets an HttpOnly `lqz_session` cookie. Sessions are hashed tokens in Postgres, TTL 720 h | Built around cookies (§5) |
| Auth (agents) | One shared email + password (`/api/auth/password`), rate-limited per IP; sets the cookie | The team app needs a token variant (§5.7). Shared login = one user for every phone |
| CSRF | `auth.SameOrigin`: every non-GET `/api/*` must carry an allowed `Origin` (or `Sec-Fetch-Site: same-origin`) | **Native apps send no Origin, so every POST is rejected with 403** (§5.1) |
| WebSocket | `/api/ws`: Origin required and must be allowed; session taken from the cookie only | **Same problem** (§5.1) |
| Files | `/api/attachments/{id}`, `/api/gallery/photos/{id}`, `/api/avatars/{id}`: relative URLs, authorised by cookie | The app sends the bearer header on image requests. No API change |
| Push | Phase 6 (Web Push) not built. In-tab Notification API + chime in `chat-core` | Design phase 6 once for web push **and** mobile push |
| Deploy | Phase 8 not built: no CI workflows, only `apps/api/Dockerfile` | The app ships through EAS. It must not affect web images (§6.2) |

Overall: the layering is already right for mobile. Logic sits in a workspace package, the
contract is in `docs/api/*.md`, Zod validates every response, and the backend is one API.
What blocks mobile is narrow: **cookie-only auth, Origin-based CSRF, and a few browser globals
in shared code.**

---

## 2. Tech stack

| Concern | Choice | Why / rejected alternatives |
|---|---|---|
| Framework | **Expo** (current stable SDK when the spike starts; New Architecture) | Same TypeScript, Zod and React Query as web, so `chat-core` is reused. EAS builds installable APKs / iOS builds, and expo-updates ships JS fixes. Rejected: **Flutter** (Dart, no code sharing); **Capacitor wrapping the website** (fastest, but scroll, keyboard and gestures stay web-grade; a portfolio piece would show little native skill); bare React Native (more native work, nothing gained) |
| Navigation | **Expo Router** (native stack, native tabs, `formSheet` modals) | File-based like TanStack Router; real native transitions and swipe-back |
| Animation | **react-native-reanimated** (UI-thread worklets, springs, layout animations) + **react-native-gesture-handler** | Basis for everything in §8 |
| Keyboard | **react-native-keyboard-controller** | Keeps the composer on the keyboard frame by frame, with interactive dismiss. The biggest difference between a cheap chat and a premium one |
| Chat list | **@legendapp/list** (built for chat: starts at the end, keeps position when older messages load); FlashList as the alternative | Spike both on a real Android phone |
| Styling | **React Native `StyleSheet` + typed tokens** from `@lqz/design-tokens` | Web Tailwind classes and `.frame`-style CSS can't be shared anyway. Avoids NativeWind (its Tailwind v4 support is still maturing) |
| Data | **TanStack Query** (same keys as web) + query cache persisted to MMKV | Chat opens instantly from cache. Skeletons are rarely seen |
| Storage | **react-native-mmkv** (synchronous) for outbox and cache; **expo-secure-store** for the session token | MMKV matches `OutboxStore`'s synchronous `Storage` interface. The token goes in the Keychain / Keystore, never in MMKV |
| Images | **expo-image** (disk + memory cache, `headers` for bearer auth, fade-in) | Private files need the auth header |
| Media input | expo-image-picker, expo-camera (only if the picker is not enough), expo-document-picker | Attachments |
| Sign-in | **expo-web-browser** `openAuthSessionAsync` (ASWebAuthenticationSession / Custom Tabs) against the **existing** OIDC flow; **expo-apple-authentication** if Apple is required | §5.2 |
| Push | **expo-notifications** + Expo Push Service (FCM/APNs underneath) | One HTTPS call from Go. Can move to direct FCM/APNs later without changing the app |
| Feel | **expo-haptics**, **expo-audio** (chime), expo-blur, expo-linear-gradient; @shopify/react-native-skia only if the gold sheen needs it | §8 |
| Fonts | expo-font with **static** Bricolage Grotesque and Inter weights | Variable fonts are unreliable in React Native |
| Crash reports | Sentry React Native (record in DECISIONS.md) | Can't see errors on users' phones otherwise |
| Tests | `bun test` for shared logic (as now), jest-expo for components, **Maestro** for device end-to-end flows | Matches TESTING.md |
| Build / release | **EAS Build + Update** (fingerprint runtime version), APKs on GitHub Releases | Doesn't touch web deploy; no store submission |

Each new dependency gets a line in `docs/DECISIONS.md` when it is added (PLAN §6 rule 9).

---

## 3. Proposed repository structure

Adapted to what exists. **No renames or moves of web/admin code.**

```
apps/
  web/            unchanged
  admin/          unchanged
  api/            + bearer sessions, mobile sign-in handoff, agent token login,
                    push devices, account deletion
  mobile/         NEW: customer Expo app   (bundle id …app,   scheme lqzone://)
  mobile-admin/   NEW: team Expo app       (bundle id …team,  scheme lqzone-team://)
packages/
  chat-core/      = shared types + validation + API client + chat and inbox logic
                    (kept, made portable)
  chat-ui/        web components only (unchanged; theme.css stays the web source)
  design-tokens/  NEW: colors, type, radii, motion and spacing as a TS object
  mobile-kit/     NEW: React Native code both apps use (see below)
```

**`@lqz/mobile-kit`** holds what the two apps would otherwise copy:

| Part | Contents |
|---|---|
| `theme` | Tokens from `@lqz/design-tokens` as React Native styles, fonts loading |
| `motion` | Press-scale wrapper, springs, entrance presets, reduced-motion handling (§8) |
| `haptics` | One map of event → haptic, so both apps feel the same |
| `chat` | Message bubble, message list, composer, typing dots, receipts, attachment tray, image viewer, date separators |
| `ui` | Button, avatar, badge, sheet, banner, empty / error states, confirm dialog |
| `platform` | `configureApi` with SecureStore token, MMKV storage adapter, realtime environment (AppState, NetInfo), push registration, `X-Client` header, forced-update check |
| `metro` | One Metro config helper for the bun workspace and React dedupe, used by both apps |

The chat thread is the same component in both apps: the customer sees the support team on the
left; the agent sees the customer on the left. Each app only adds its own screens around it.

How the requested packages map onto this repo:

| Requested | Decision | Reason |
|---|---|---|
| `packages/shared-types` | **= `@lqz/chat-core/api/schemas`** | Types are `z.infer` of the Zod schemas; a separate package would split one source of truth in two |
| `packages/validation` | **= same** | The same schemas validate requests and responses |
| `packages/api-client` | **= `@lqz/chat-core/api/endpoints` + `client`** | Already used by web and admin. Splitting means import churn in both with no gain. Rename later only if non-chat consumers appear |
| `packages/shared-utils` | **Not now** | No platform-neutral non-chat utilities exist yet. Create it when the second one appears |
| `packages/design-tokens` | **Create** | The only real gap: mobile needs token values that CSS custom properties can't provide |

---

## 4. What can be shared

| Module (`packages/chat-core/src`) | Status | Change needed |
|---|---|---|
| `api/schemas.ts`, `chat/messages.ts`, `timeline.ts`, `receipts.ts`, `typing.ts`, `inbox.ts`, `unread.ts`, `outbox.ts` (pure parts), `chat/queries.ts`, `queryClient.ts`, `chat/urls.ts` `backoffDelay` | ✅ portable as is | None |
| `useThread.ts`, `useTyping.ts` | ✅ portable (React only) | None |
| `api/client.ts` (`apiFetch`) | 🟡 relative URL + `credentials: "same-origin"` | `configureApi({ baseUrl, authHeader })`; defaults = today's behaviour |
| `api/endpoints.ts` uploads (XHR + FormData + `Blob`) | 🟡 React Native's FormData takes `{ uri, name, type }`, not Blob | Widen the file type; add the auth header to XHR when configured |
| `chat/outboxStore.ts` | 🟡 already takes a `Storage`; uses `crypto.randomUUID` and the `storage` event (guarded) | MMKV adapter in mobile; UUID via an injectable function (Hermes has no `crypto.randomUUID`) |
| `realtime.ts` | 🟡 `window`/`document` online and visibility events, `navigator.onLine`, socket URL from `location` | Optional environment argument: `{ url, isOnline, onResume, createSocket }`. Defaults = browser |
| `chat/useOutbox.ts` | 🟡 `document`/`window` events to flush | Same environment hook |
| `chat/useNotifications.ts`, `useSound.ts`, `sound.ts`, `useMarkRead.ts` | ❌ web only (Notification, AudioContext, document visibility) | Stay. Mobile writes its own versions with expo-notifications, expo-audio and AppState |
| `chat/fixtures.ts` | test only | — |
| `chat/inbox.ts` (list merging, tab filters, counts), agent endpoints (inbox, assign, read, customer, notes, scam, stats, gallery, live wins, settings) | ✅ portable | Used by the team app unchanged |
| `packages/chat-ui/*` | ❌ DOM components | Stay. Only the token **values** go to `@lqz/design-tokens` |
| `apps/web/src/lib/cms/*` (Mino parsing) | Server only (secret token) | Reused **through** public JSON routes on the web server (§5.5), not imported by mobile |

**Guard:** a `bun test` in chat-core that fails if any module on the "portable" list
mentions `window`, `document`, `localStorage`, `Notification`, `AudioContext` or `XMLHttpRequest`
outside an injected default. This stops browser-only code from creeping into mobile.

---

## 5. Authentication and API changes

All changes are additive. Cookie behaviour for web and admin stays identical. Contracts are
updated in `docs/api/*.md` first (PLAN §6 rule 13).

### 5.1 Bearer sessions (same sessions table)

- `requireUser` and the WebSocket handler accept `Authorization: Bearer <token>` **in addition
  to** the cookie. The token is the same random session token (stored hashed), so there is no
  second session system.
- **CSRF:** the Origin check stays for cookie requests. A request authenticated **only** by a
  bearer header skips it: a bearer header is never sent automatically by a browser, so CSRF
  doesn't apply. A request that has a cookie is still checked.
- **WebSocket:** a handshake authenticated only by a bearer header (no session cookie) skips the
  `Origin` check. (Built 2026-12-06. The first idea, "allow a *missing* Origin only with a
  bearer", doesn't work: React Native on Android adds its own `Origin` derived from the socket
  URL.) React Native's `WebSocket` can send headers.
- **Step 5 must return the token in the response body only, never `Set-Cookie`:** React Native
  on Android shares one cookie store, and its WebSocket would then send the cookie, which turns
  the handshake back into a cookie request and fails the Origin check.
- Migration: `sessions` gains `client` (`web` | `mobile`), `device_name`, `last_seen_at`.
  Mobile sessions slide (renewed on use), so users stay signed in like in other apps.
- Close sockets when a session expires (already open item 3 in STATUS.md). Needed before
  mobile, because phones keep sockets for long periods.

### 5.2 Google sign-in on the phone (recommended: reuse the existing flow)

1. The app makes a PKCE pair and opens
   `https://<domain>/api/auth/google/start?app=mobile&challenge=<S256>` in an auth session
   (system sheet on iOS, Custom Tab on Android).
2. The API runs **today's** Google flow unchanged (state, nonce, PKCE with Google). In the
   callback, for `app=mobile`, it doesn't set a cookie. It stores a single-use **handoff code**
   (random, 60 s, bound to the app's challenge) and redirects to `lqzone://auth?code=…`.
3. The app calls `POST /api/auth/mobile/exchange { code, verifier }` and gets
   `{ token, user }`. The token goes into SecureStore.

Why: no new Google client IDs, and no new token-verification code. The session token never
appears in a URL; a stolen code is useless without the verifier.

This handoff also works for direct installs: the native Google SDK route would need each
build's signing fingerprint registered with Google, the handoff doesn't.

Alternative (later, for the one-tap native sheet): native Google Sign-In sends an ID token to
the API. **Today's `ParseIDToken` doesn't check the signature.** That is correct for the code
flow, where the token comes straight from Google over TLS, but **not acceptable** for a token
the client hands in. That route needs JWKS signature checks and the iOS and Android client
IDs added to the accepted audiences.

**Sign in with Apple:** not needed (the App Store rule that would require it doesn't apply
outside the store). Optional later: `expo-apple-authentication` →
`POST /api/auth/apple { identityToken, nonce }` → JWKS-verified → same users and sessions
tables (users gain an `apple_sub`; email may be a private relay address).

### 5.3 Base URL, versions and compatibility

- The app calls `https://<domain>/api/...` (the same Traefik routing as web). Native apps
  aren't subject to CORS, so there is nothing to configure.
- Old app versions stay installed for months, so **API changes must stay backward compatible**
  (additive fields; Zod `.passthrough`/optional on the client).
- The app sends `X-Client: lqz-mobile/<version> (<platform>)`.
  `GET /api/app/config` → `{ minVersion, download }` lets a broken old version be told to update;
  since 2026-12-11 the owner sets the minimum in Mino (App downloads), env is a floor.

### 5.4 Push notifications (phase 6, designed for both)

> Built 2026-12-07 for Android, with changes: Firebase directly instead of Expo push, and no
> socket check. [push-v1.md](../api/push-v1.md) and DECISIONS.md are authoritative; below is the
> original plan.

- Migration: `push_devices (id, user_id, session_id, app, platform, expo_token, created_at,
  last_seen_at)`; `POST /api/me/push-devices`, `POST /api/me/push-devices/{id}/delete`, and
  removal on logout. Tied to the **session**, not only the user, because every team phone is the
  same user while the agent login is shared; signing out one phone stops only its pushes.
- Customer app: a team reply while the customer has no live socket.
- Team app: a new customer message (grouped per conversation so a burst is one notification),
  a new conversation, and later "unassigned waiting too long". Quiet hours per device.
- The phase-6 delivery worker sends Web Push **or** Expo push. It applies the same rules: no
  push while a socket is live, never for messages already read, short preview only, and it
  removes tokens that Expo reports as invalid.

### 5.5 CMS content for the app

The Mino token must stay on a server. The **web server** exposes public, cacheable JSON that
reuses the existing `lib/cms` code exactly: `/content/site.json`, `/content/rules.json`,
`/content/games.json` (TanStack Start server routes, `Cache-Control: public, max-age=30`).
There is no Mino logic in Go and no duplication. Contract added to `docs/api/cms-v1.md`.

### 5.6 Account deletion (recommended, not required)

Not required outside the App Store, but expected of a production-grade app that stores
personal data. `POST /api/me/delete` (with confirmation): revoke sessions, delete or anonymise messages and
files according to a rule the owner decides, remove push devices. The website gets the same
control.

### 5.7 Team app sign-in

- `POST /api/auth/password` gains a token variant (`{ email, password, client: "mobile" }` →
  `{ token, user }`, no cookie), with the same rate limit and constant-time checks. Agents
  only: the customer app never calls it.
- **App lock:** the team app sees every customer's messages, so it locks with Face ID /
  fingerprint / device passcode (expo-local-authentication) after 5 minutes in the background.
  The session stays; only the screen is locked.
- **Lost phone:** a "Signed-in devices" list (from `sessions.device_name`, `last_seen_at`) with
  "Sign out" per device, in the team app and the web inbox. Needs
  `GET /api/me/sessions` + `POST /api/me/sessions/{id}/revoke`.
- **Shared login caveat:** while there is one shared agent account, the device list is the only
  way to tell phones apart, "Mine" means "the shared account's", and changing the shared
  password doesn't sign phones out unless the API revokes all agent sessions when it changes
  (it should; add that). Per-agent accounts (phase 5) fix all three.

---

## 6. Compatibility issues and risks

### 6.1 Store policy

Not applicable: the apps are not submitted to any store and involve no real money. If that
ever changes, review Apple's guidelines on sign-in (4.8), account deletion (5.1.1) and
gaming (5.3), and Google Play's equivalents, before submitting.

### 6.2 Monorepo and tooling

| Issue | Plan |
|---|---|
| bun **isolated** linker + Metro | Expo's monorepo support resolves through workspace symlinks. **Spike first** (step 1). Only if it fails: `install.linker = "hoisted"`, after confirming web and admin still build and test. |
| **Duplicate React**: `chat-core` has its own `node_modules/react` (devDependency); web solves it with Vite `dedupe` | Metro `resolver` forces `react`, `react-native`, `@tanstack/react-query` and `zod` to `apps/mobile`'s copies (`extraNodeModules` + `disableHierarchicalLookup`, or `resolveRequest`). Without this: "Invalid hook call". |
| **React version pinning**: each Expo SDK pins an exact React; web uses `^19.2.0` | Isolated installs allow different versions per app. Shared packages keep React as a **peer** range wide enough for both. |
| TypeScript 6 in the repo | Babel strips types, so the build is unaffected. Check that `tsc` works with Expo's tsconfig base in the spike. |
| Biome | Same config; `apps/mobile` gets `biome.json` like the others, so root `bun run check` covers it. |
| Web deploy images | When phase 8 writes the web Dockerfile, install only the web workspace (`bun install --filter web`) so Expo dependencies never enter server images. |
| `crypto.randomUUID`, `AbortSignal.timeout`, `DOMException` on Hermes | Inject a UUID function (expo-crypto). `apiFetch`'s `instanceof DOMException` abort check needs a name-based check. Covered by chat-core tests. |
| Zod 4 on Hermes | Works; measure bundle and startup in the spike. |

### 6.3 Platform behaviour

- **Background sockets:** iOS suspends apps. Real-time works only in the foreground;
  delivery while away is push (§5.4). Catch-up with `after=` on resume (already built).
- **Uploads:** large photos are resized and compressed before upload (expo-image-manipulator).
  The server still validates and strips metadata as it does now.
- **Deep links:** `lqzone://` for auth. Universal Links / App Links (`https://<domain>/chat`
  opens the app) need the domain (phase 8).

### 6.4 Distribution and the live system (no stores)

| What | How |
|---|---|
| Android apps | **EAS Build → signed APKs** (one per app), attached to a GitHub Release and linked from the portfolio. Anyone can install them (Settings → allow unknown apps). JavaScript-only fixes reach installed apps through EAS Update; native changes need a new APK |
| iOS apps (later) | §6.6 |
| Backend | Phase 8 deploy: API, website, web inbox, Mino and PostgreSQL on the VPS, one domain, HTTPS, `/api` (with WebSocket) routed to the API. The apps use the same `https://<domain>/api` |
| Showcase | Screen recordings of the key interactions (§8) in the portfolio and README, next to the APK links |

**Data on the live system.** Because it is public and the agent login is shared:

- Only **sample data**: made-up customers and messages, the sample games. A nightly job
  resets the sample conversations, and a "Demo" ribbon shows in both apps and the inbox.
- Customer app: real Google sign-in. The Google OAuth consent screen must be set to
  **In production** (basic scopes don't need verification); in "Testing" mode only listed
  test users can sign in. Visitors' own chats are removed by the nightly reset (stated on the
  sign-in screen).
- Team app: the demo agent login is shown on its sign-in screen. Anyone can then read and
  answer the demo inbox. That is the point of a demo, and the reason it must hold no real data.
- If a real business ever uses it: a separate production deployment without the shown
  login, and per-agent accounts.

### 6.5 Two apps in one repo

- Two EAS projects, two bundle ids, two icon sets (the team app's badge gets a "TEAM" ribbon
  so the two are never mixed up), two deep-link schemes, separate EAS Update channels.
- One Metro config helper in `mobile-kit`, so a fix applies to both.
- Both apps pin the **same Expo SDK** and upgrade together, so `mobile-kit` is built for one
  React Native version at a time.

### 6.6 iOS later

Built with Expo from day one, so iOS needs no rewrite. What the later iOS pass adds:

- Apple Developer membership (paid, yearly) for device installs (ad hoc / TestFlight) and push
  (APNs key in EAS).
- Face ID permission text for the team app lock, iOS keyboard and safe-area checks, the
  iOS-specific haptics and sheet behaviour in §8, and the Maestro flows on an iOS simulator.
- Rules for the Android-first build so that pass stays small: only libraries that support both
  platforms, no Android-only APIs without an iOS branch, and both platforms build in CI from
  the start (the iOS build only compiles until the pass).

### 6.7 Production grade without the stores

What makes it production grade when no store reviews it:

- **CI (GitHub Actions):** on every push, typecheck, Biome, `bun test` for all workspaces, and
  `go test` + `go vet`; on a version tag, EAS builds both apps and attaches the APKs to the
  release.
- **Releases:** semantic versions, a changelog, EAS Update channels (`preview`, `production`)
  with the fingerprint runtime policy so JavaScript updates never reach an incompatible build.
- **Crash and error reporting:** Sentry in both apps (source maps uploaded by EAS) and an
  error boundary per screen.
- **Security:** token in Keychain / Keystore, app lock in the team app, no secrets in the app
  bundle (Mino token stays server-side), certificate-valid HTTPS only, logout revokes the
  session on the server.
- **Reliability:** offline outbox, idempotent send, catch-up, forced-update check
  (`/api/app/config`).
- **Quality:** Maestro end-to-end flows in CI on an Android emulator; accessibility and
  performance budgets (§8.5).

---

## 7. Customer app: scope and screens (v1)

Navigation: **native tabs**: **Chat** (default) · **Gallery** · **Rules** · **Account**.
Signed out: a single sign-in screen. Rules & Games come from the CMS (§5.5).

| Screen | Contents | States |
|---|---|---|
| Splash → Sign in | Badge on plum, headline from CMS, "Continue with Google" (+ Apple on iOS) | loading, cancelled (silent), error with retry, offline |
| Chat | Thread (same reliability: outbox in MMKV, idempotent `clientId`, catch-up), composer (text, emoji keyboard, attach: photos / camera / file), typing, receipts, unread divider, date separators, image bubbles → viewer | first-run empty state, offline banner, failed message (retry/delete), API unavailable |
| Gallery | Category chips, photo grid, captions and links, full-screen viewer | empty, error, hidden photos never shown (server-side already) |
| Rules & Games | Game circles grid; rules as a list of cards, one open at a time (owner, 2026-12-07) | CMS unavailable, not published yet |
| Account | Photo (change/remove), your note for the team, sound on/off, notifications on/off (opens settings if denied), sign out, **delete account** | — |
| Push | Agent reply when the app is in the background → tap opens Chat | permission asked **after** the first message is sent, not on launch |

Live wins: a list next to Rules and Games while the team has the banner switched on (owner,
2026-12-07; first planned as the website's scrolling strip).

Not in v1: Home/About marketing pages, payments.

## 7b. Team app: scope and screens (v1)

Navigation: **native tabs**: **Inbox** (default) · **Dashboard** · **Gallery** · **More**
(live wins, settings, devices, sign out). Signed out: email + password screen. Locked: app-lock
screen (§5.7). Only features the web inbox already has; nothing new in the API except §5.

| Screen | Contents | Notes |
|---|---|---|
| Inbox | Tabs All · Unread · Unassigned · Mine with counts; rows with avatar, name/nickname, last message, time, unread badge, green online dot, red SCAM badge; search | Live updates over the socket; pull to refresh; swipe actions (§8.6) |
| Conversation | Shared thread (customer on the left), composer with attachments (photos, camera, files), typing, receipts, assign button | Opens from a push straight to the conversation |
| Customer panel (sheet) | Google name and photo, nickname, team note, the customer's own note (read-only), online/offline, mark as scammer with reason | Same rules as web |
| Dashboard | Today / week / month vs previous, waiting now + longest wait, daily chart, busiest hours, first-reply time | Read-only; polls every 60 s while open |
| Gallery | Categories (create, rename, reorder, delete), upload from camera roll (several at once, per-file progress), caption / link / audience, move, delete | Phone uploads are the main reason to have this on mobile |
| Live wins | Add (player, game, amount, text, with the same suggestions), list, delete; banner on/off | Customers see the list in their app when it's on |
| Settings | Chat history retention, with the web's typed confirmation (owner, 2026-12-07; first planned view only); notifications and quiet hours; signed-in devices | |

## 7c. What each app contains

| Feature | Customer app | Team app |
|---|---|---|
| Chat thread + composer + attachments | ✅ own conversation | ✅ any conversation |
| Inbox, assignment, customer panel, scam flag | — | ✅ |
| Gallery | view | manage + upload |
| Rules & Games | ✅ | — |
| Live wins | banner | manage |
| Dashboard, settings | — | ✅ |
| Sign-in | Google (+ Apple) | shared email + password, then app lock |
| Push | team replies | new messages / conversations |

---

## 8. Micro-interactions: making it feel premium

### 8.1 Principles

1. **Respond on touch-down, finish on release.** Visual feedback within one frame of the
   finger landing (UI-thread worklet), never after a network call.
2. **Physics, not timelines.** Anything a finger moves uses springs that carry the gesture's
   velocity and can be interrupted mid-flight. Fixed-duration easing is for things the user
   doesn't touch.
3. **Motion explains cause.** A sent message grows out of the composer; a viewer opens out of
   the tapped photo; the active pill slides from the old choice to the new one.
4. **One hero motion per screen.** Everything else is quiet: fades of 160–240 ms, 8–12 px
   moves.
5. **Haptic, visual and sound land on the same frame**, and haptics are rare enough to mean
   something.
6. **Same brand, native manners.** Gold and plum as on the web, with platform conventions:
   swipe back, sheets, context menus, the system share sheet.
7. **Reduced motion is designed, not disabled:** moves and scales become 150 ms crossfades.
   Haptics stay (they help orientation).

### 8.2 Motion tokens (in `@lqz/design-tokens`, shared with web)

| Token | Value | Use |
|---|---|---|
| `ease.outQuart` | `cubic-bezier(0.25, 1, 0.5, 1)` | default non-gesture easing (same as web) |
| `ease.outExpo` | `cubic-bezier(0.16, 1, 0.3, 1)` | larger entrances |
| `duration.instant / quick / base / slow` | 100 / 160 / 240 / 360 ms | press tint / fades / most transitions / screen-level |
| `spring.snappy` | damping 20, stiffness 380 | presses, toggles, pill indicator |
| `spring.smooth` | damping 26, stiffness 220 | sheets, layout, viewer dismiss |
| `spring.pop` | damping 12, stiffness 260 | unread badge and receipt tick only |
| `distance.nudge / move` | 8 / 16 px | entrances; never more than 24 |

### 8.3 Interaction specs

| Interaction | Feel | Haptic |
|---|---|---|
| **Any press** (buttons, rows, chips) | Scale 0.97 + slight dim on press-in (`snappy`), spring back on release. Gold buttons brighten the inner highlight. Cancels cleanly if the finger slides off | none |
| **Primary CTA first appearance** | One gold sheen sweeps across it once (as on web). Never loops | none |
| **Send message** | The bubble appears at the bottom rising 12 px, scaling 0.96→1 and fading in over 240 ms; the composer clears in the same frame; the send button lifts and settles. Status: clock → ✓ (crossfade) → read ✓✓ turns gold with a `pop` (1.15→1) | light impact |
| **Incoming message** | Slides 8 px from the left + fade, 220 ms. If you're scrolled up, no jump: the "↓ 1 new" pill pops in instead | none in-chat; chime only if sound is on and the phone isn't silenced |
| **Typing indicator** | Three dots in a 1.2 s wave; the row eases its height in so the list never jumps | none |
| **Keyboard** | The composer rides the keyboard frame by frame; drag the thread down to dismiss it interactively (iOS); the list keeps its bottom anchor | none |
| **Scroll-to-latest button** | Appears after scrolling up about one screen (fade + 8 px); the unread count pops; tap = smooth scroll | selection |
| **Load older messages** | Content above grows without moving what you're reading (keeps position); small spinner in the header area | none |
| **Failed message** | Bubble does two 6 px shakes and gets a red hairline with Retry / Delete; retry crossfades back to "sending" | error notification |
| **Offline / back online** | After 2 s offline (debounced, so no flicker) a slim blurred banner slides down under the header; on reconnect it turns green "Back online" for 1.2 s, then collapses | none |
| **Tabs** | Native tab bar; the selected icon fills and the gold tint crossfades | selection |
| **Rules switch** | The gold pill slides between chips (`snappy`); content slides in from the side it came from + fade (as on web); swipe left/right between rules with rubber-band at the ends | selection |
| **Gallery → viewer** | The photo grows from its grid cell into full screen (`smooth`); pinch-zoom with rubber-banding; double-tap zooms to the tapped point; swipe down to dismiss, with the backdrop fading in proportion to the drag and velocity deciding close vs snap back | light impact on close |
| **Pull to refresh** | The crown badge rotates with the pull; one tick at the threshold; on release it spins like a flipped coin until data arrives | selection at threshold |
| **Attach sheet** | Native form sheet (Photos · Camera · File); thumbnails appear in the tray with a gold progress ring that fills, then fades into a check | success notification when all finished |
| **Long-press a message** | Bubble lifts (scale 1.03 + shadow), background dims and blurs, native context menu (Copy) | medium impact on lift |
| **Unread badge** | Pops in (0.6→1.15→1, `pop`) when the count rises; no animation when it falls | none |
| **Toggles** (sound, notifications) | Native switch with a gold track | selection |
| **Sign-in → chat** | After auth, the badge shrinks toward the chat header while the thread fades up (one hero motion) | success notification |
| **Splash** | The badge on plum scales 0.96→1 as the splash fades into the first screen | none |
| **Loading** | Cache first, so the chat opens with the last data immediately. Skeletons only on first ever load: a soft plum shimmer (1.4 s), replaced by a 200 ms crossfade | none |
| **Images** | expo-image 200 ms fade-in from the cache; never pop in | none |

### 8.3b Team app interactions

The team app is a tool used all day, so it is **faster and quieter** than the customer app:
shorter durations (use `quick` where the customer app uses `base`), no sheen or hero
entrances, and haptics only where they confirm an action.

| Interaction | Feel | Haptic |
|---|---|---|
| **Swipe an inbox row** | Right: "Assign to me" (gold); left: "Mark read" (violet). The action icon scales in as you drag and **locks in at the threshold**; release past it and the row springs back with the new state; release before it and nothing happens | selection at the threshold, light impact on commit |
| **New conversation or message arrives** | The row moves to the top with a layout animation (others slide down, not jump) and its background glows faintly gold, fading over 1.2 s. If you're scrolled down, a "↑ New" pill appears instead of moving the list under your finger | none (push covers the background case) |
| **Tab counts** | Count changes roll like a slot reel (digit slides up), matching the website's reels | none |
| **Opening a conversation** | Native push transition; the row's avatar and name continue into the header (shared element) | none |
| **Customer panel** | Native sheet with medium and large detents; drag to resize, flick to close | none |
| **Mark as scammer** | Confirmation sheet; on confirm the badge stamps in (scale 1.2→1, red ring pulses once, like the web alert ring) | warning notification |
| **Dashboard** | Figures count up once on first open (not on every 60 s refresh); bars grow from the baseline staggered by 20 ms; pull to refresh | none |
| **Gallery upload** | Thumbnails appear immediately with a gold progress ring each; failures get a red ring and a Retry tap | success when all done, error per failure |
| **Reorder categories** | Long-press lifts the chip (scale 1.05, shadow), others slide out of the way, drop settles with `snappy` | medium on lift, light on drop |
| **App lock** | Blur covers the screen the moment the app goes to the background (so the app switcher never shows customer messages); unlock fades the blur out | success on unlock |

### 8.4 Sound

The same customer chime as the web (`CHIME_GAIN_LOUD`), via expo-audio in the **ambient**
category, so it respects the silent switch and never interrupts the user's music. On/off in
Account.

### 8.5 Craft and performance bar

- Every animation runs on the UI thread (Reanimated); only `transform` and `opacity` animate,
  plus layout animations for height changes.
- Target 60 fps on a mid-range Android phone that is a few years old, and 120 fps on ProMotion
  iPhones. Test on real devices, not only simulators.
- Cold start to a usable chat (from cache) in under 2 s on a mid-range Android.
- Hit targets ≥ 44 pt; Dynamic Type supported (layouts tested at the largest sizes);
  VoiceOver/TalkBack labels on every control; reduced motion handled as in §8.1.7.
- **Avoid:** bouncing everything, confetti, looping ambient effects (other than typing dots),
  long entrance sequences every time the app opens, haptics while scrolling, and custom
  imitations of native controls (back swipe, sheets, menus).

---

## 9. Step-by-step plan

Each step keeps web and admin green: `bun test`, `typecheck`, `check`, `build` for web, admin,
chat-core and chat-ui, plus `make test` and `go vet` for the API.

| # | Step | Touches web? | Done when |
|---|---|---|---|
| 0 | **Owner decisions** (§10) | no | Answers recorded in DECISIONS.md |
| 1 | **Spike** on a branch: `create-expo-app` in `apps/mobile`, Metro config for the bun workspace, import one schema from `@lqz/chat-core`, run on a real Android phone. Measure the chat list candidates | no (lockfile only) | App boots on Android with one React copy; web and admin builds unchanged |
| 1b | **Local device setup**: `bun run dev:mobile` (`adb reverse` for 3000/3001/8080 + Metro), dev builds allow HTTP to localhost | no | The emulator or phone opens `http://localhost:3000` and reaches the local API |
| 2 | **`@lqz/design-tokens`** + test that `theme.css` values match it | no (web still uses theme.css) | Tokens test passes |
| 3 | **Portable chat-core**: `configureApi`, realtime/outbox environment arguments, upload file type, UUID injection, portability guard test. Defaults = current behaviour | only through defaults | All 52+ web tests and chat-core tests pass unchanged |
| 4 | **API: bearer sessions + CSRF/WebSocket rules** (contract, migration, Go tests: bearer accepted, bearer-only skips Origin, cookie still checked, WS without Origin only with bearer, expiry closes sockets) | no | Integration tests pass; web end-to-end check unchanged |
| 5 | **API: mobile sign-in handoff**, `app/config`, account deletion | no | Tests for single-use code, expiry, verifier mismatch |
| 6 | **Web: public CMS JSON routes** | additive | Contract + tests; existing pages unchanged |
| 7 | **`@lqz/mobile-kit`**: theme, motion, haptics, platform adapters, the shared chat thread and composer, Metro helper | no | Both empty app shells render the same thread from sample data on both platforms |
| 8 | **Customer app**: sign-in, chat (outbox/catch-up), attachments, gallery, rules & games, account | no | Maestro flows: sign in, send offline then reconnect, retry, attach, view gallery |
| 9 | **API: agent token login, sessions list/revoke, revoke on password change** | no | Go tests: token login only for agents, rate limit, revoke |
| 10 | **Team app**: sign-in + app lock, inbox with swipe actions, conversation, customer panel, dashboard, gallery uploads, live wins, devices | no | Maestro flows: sign in, reply, assign, mark read, upload photo, lock and unlock |
| 11 | **Push** (phase 6 work: web, customer app, team app). _Both apps built 2026-12-07; needs the Firebase project and a device check. Web push not built_ | adds web push | Delivery tests; real-device push on Android for both apps (iOS in step 14) |
| 12 | **Polish pass** against §8 on real devices, accessibility, performance budgets | no | Checklist in §8.5 met for both apps; §6.7 in place |
| 12b | **Deploy (phase 8)**: Dockerfiles for web/admin (web installs only its own workspace), Dokploy services, domain + HTTPS, `/api` + WebSocket routing, production env, backups, uptime checks, CI. Sample data seeded; nightly reset; "Demo" ribbon | deploy only | Website, inbox and API live on the domain; real Google sign-in works; a deploy loses no messages |
| 13 | **Release and showcase**: CI release builds, both APKs on GitHub Releases, icons and splash, README with screen recordings | no | Both APKs install on a clean Android phone and work against the live system; a message from the customer app appears in the team app and the web inbox in real time, and back |
| 14 | **iOS pass** (later, §6.6) | no | Both apps run on an iPhone with push |

Steps 2–6 and 9 are the only changes to existing code: small, additive, each behind defaults that
keep today's behaviour.

---

## 10. Questions for the owner

Answered 2026-12-06: two apps (customer + team); Android first, iOS later; everything
deployed and connected; not published to stores; no real money. Still open (defaults in
brackets, used unless the owner says otherwise):

1. Shared agent login or per-agent accounts? [keep the shared login]
2. Account deletion: delete the customer's messages and files, or anonymise? [delete]
3. Live system holds sample data only, with the demo logins shown? [yes]
4. Domain name for the deploy? (needed for step 1b; no default)
5. App names on the home screen? ["Lucy's Queen Zone" and "LQZ Team"]

# Feature catalogue

Every feature requested for the platform, which phase delivers it, and its status.
Status: ✅ done · 🟡 in progress · ⬜ planned · ➖ dropped (with reason).

Phases are defined in [PLAN.md](PLAN.md) and detailed in [phases/](phases/).

## Customer website

| Feature | Phase | Status | Notes |
|---|---|---|---|
| Home page (hero, intro, how it works, updates, closing CTA) | 1 | ✅ | Copy from Mino; updates can have a link |
| About page | 1 | ✅ | |
| Contact page | 1 | ➖ | Replaced by the Chat page — support happens in chat |
| Chat page (`/chat`) | 2 | ✅ | Full page under the site header (no side column, no footer), like the inbox |
| Team name instead of agent names for customers | 4 | ✅ | `SUPPORT_NAME` (API env, default “Lucy Queen Zone”): chat header, reply labels, typing, notifications; enforced by the API |
| Responsive navigation (desktop + full-screen mobile menu) | 1 | ✅ | |
| Logo / brand mark | 1 | ✅ | Owner's round badge (`public/brand/`) + typeset wordmark; whole UI restyled to it (2026-12-06) |
| Footer | 1 | ✅ | |
| 404 page, skip link | 1 | ✅ | |
| Rules & Games page (`/rules`, tabs; games grid with pictures) | 7 | ✅ | 15 sample games until the owner adds the real ones; From Mino (`rule` type), in nav, footer and chat rail; empty / unavailable states; [api/cms-v1.md](api/cms-v1.md) |
| CMS-powered content (Mino) | 7 | ✅ | All copy (site info, home, about, rules, gallery/chat texts, steps, values, updates, chat notes, contact channels) — [api/cms-v1.md](api/cms-v1.md) |
| Persistent chat launcher on every page | 3 | ✅ | Floating link to `/chat` with unread badge; expandable panel not built |
| Motion on every website page | 1 | ✅ | Smooth scroll, word-rise headings, staggered reveals, game circles pop, rule switch, header hides on scroll down, rolling nav, button light sweep, reel spin, cursor spotlight, marquee lights; off for reduced motion (2026-12-06) |
| SEO meta, sitemap, Open Graph | 8 | ✅ | Per page: title, description (from Mino), canonical, Open Graph + Twitter card with `/brand/share-1200x630.png`; JSON-LD (WebSite + Organization) on `/`; `noindex` on `/chat` and the gallery; `/robots.txt` and `/sitemap.xml` (`/`, `/about`, `/rules`, `/app` once there is an APK). Production must set `SITE_URL`. `src/lib/seo/`, tested; checked on the dev server |
| Android app downloads on the website (`/download`, in the header and footer menu) and in the agent inbox (rail **Download**; phones: account menu): APKs uploaded in Mino → *App downloads* (stored on Spaces in production), with version and size | 9 | 🟡 | [cms-v1](api/cms-v1.md) `app-download`. Website: customer app only; team app only in the agent inbox. Hidden until uploaded; Mino failures can't break the site. Mino change: `.apk` stored as `.apk` with the Android type. Tested (web, inbox, Mino); both 1.0.0 APKs uploaded in the dev Mino

## Customer accounts

| Feature | Phase | Status | Notes |
|---|---|---|---|
| Sign in with Google (OIDC + PKCE) | 2 | 🟡 | Built + tested with a fake Google; needs a real OAuth client |
| Server-side sessions (HttpOnly cookie, hashed token) | 2 | ✅ | |
| Sign out | 2 | ✅ | Revokes session + closes sockets |
| Dev sign-in for local testing | 2 | ✅ | `DEV_LOGIN=true`, refused on https |
| Email/password registration | — | ➖ | Decision: customers use Google only (agents: one configured login, see above) |
| Password recovery / admin password reset | — | ➖ | No customer passwords exist. Replaced by session revocation and suspension (phase 5) |
| Account suspension | 5 | ⬜ | |
| Session list & revocation | 5 | ⬜ | |

## Chat — customer side

| Feature | Phase | Status | Notes |
|---|---|---|---|
| One ongoing conversation per customer (Messenger style) | 2 | ✅ | |
| Gallery (photos by category) for signed-in customers | 3 | ✅ | `/chat/gallery`, chat sidebar only; tabs, grid, viewer. [gallery-v1](api/gallery-v1.md) |
| Chat layout like the agent inbox (rail · thread · details panel) | 3 | ✅ | Details panel: support status, account, alerts, notes, sign out; drawer below 1280, back buttons on phones |
| Send / receive text messages | 2 | ✅ | |
| Instant delivery (WebSocket) | 2 | ✅ | |
| Optimistic send, "sending…" / failed + retry | 2 | ✅ | |
| Persistent outbox — no lost messages across reloads/offline | 2 | ✅ | See [architecture/REALTIME.md](architecture/REALTIME.md) |
| Idempotent sends — no duplicates | 2 | ✅ | |
| Gap-free catch-up after reconnect | 2 | ✅ | |
| Conversation history + load older | 2 | ✅ | |
| Message timestamps, day separators, grouping | 2 | ✅ | |
| Connection status (online / reconnecting / offline) | 2 | ✅ | Connection, not agent presence |
| Unread count in tab title | 2 | ✅ | |
| New-message sound (Messenger style) | 4 | ✅ | Two-note chime (Web Audio, no file); max one per 1.2 s; on/off switch remembered per browser (chat details panel on the website, account menu in the inbox). **Customers:** louder chime (gain 0.5 vs 0.12) for every team message, on any page of the site, looking or not. **Agents:** soft chime unless they're looking at that conversation |
| Customer reply alerts on every page | 4 | 🟡 | Signed-in customers keep a socket on Home/About/Rules etc. (`ChatAlerts`): team reply → loud chime + system notification (click → /chat) + launcher badge refresh. Not yet checked in a real browser |
| Browser notifications while tab is open but hidden or unfocused (or on another site page) | 2 | 🟡 | Logic unit-tested; not yet checked in a real browser |
| Full-screen mobile chat, safe-area + keyboard handling | 2 | ✅ | |
| Typing indicators | 3 | ✅ | Both directions, ephemeral |
| Online/offline presence of agents | 3 | ✅ | “Support online / away” in the chat header |
| Read receipts (delivered / seen) | 3 | ✅ | “Seen” both sides; forward-only markers |
| Unread counts (server-side) | 3 | ✅ | |
| Image uploads + previews | 4 | ✅ | Paperclip, paste or drag & drop; upload progress; inline images (scaled, no thumbnails yet). Local disk now; Spaces store written, not yet tried on a real bucket |
| File attachments | 4 | ✅ | PDF, text, ZIP (docx/xlsx); download cards. 10 MiB, 10 per message |
| Emoji picker | 3 | ✅ | Custom, curated, keyboard accessible, no library |
| Secure attachment access | 4 | ✅ | Every download authorized by session through the API (no public or signed URLs); sniffed types, metadata stripped |
| Message types (text, image, file, system) | 4 | 🟡 | Text + attachments done; `system` messages not built |
| Web push (notifications with site closed) | 6 | ⬜ | Service worker + VAPID |
| Email notification when offline | 6 | ⬜ | |
| Notification preferences | 6 | ⬜ | |

## Agent / admin dashboard (Business Suite style)

| Feature | Phase | Status | Notes |
|---|---|---|---|
| Agent API (list conversations, read, reply) | 2–3 | ✅ | agent-v1 inbox endpoints |
| Agent sign-in (Google, email allowlist) | 2 | 🟡 | API only; the inbox no longer shows Google (owner's request). `AGENT_EMAILS` → moves to DB in phase 5 |
| Agent inbox sign-in: email + password | 3 | ✅ | One shared login from `AGENT_LOGIN_EMAIL` / `AGENT_LOGIN_PASSWORD`; constant-time compare, 10 / min per IP; tested. Per-agent passwords later |
| Admin app (`apps/admin`) | 3 | ✅ | “LQZ Inbox”, `127.0.0.1:3001` in dev |
| Inbox: conversation list · thread · customer panel | 3 | ✅ | Rail + 3 panes ≥1280, drawer on tablet, stacked mobile |
| Filters: All / Unread / Unassigned / Assigned to me | 3 | ✅ | Counts, search, infinite scroll. Closed tab removed (owner's request) |
| Reply with minimal interaction (keyboard-first) | 3 | ✅ | j/k, Enter, a, Esc |
| Conversation assignment | 3 | ✅ | Picker + auto-assign on reply |
| Open / closed conversation status | 3 | ➖ | Owner's request: the inbox no longer closes conversations (API endpoints kept, unused) |
| Customer online indicator (green dot) | 3 | ✅ | List, thread header and customer panel; `customer.presence` + `GET /api/agent/customers/online`; offline debounced 5 s |
| Multiple support agents | 3 | 🟡 | Shared inbox, presence, other agents’ names; two-agent browser E2E pending |
| Labelled navigation rail (inbox + customer chat share it) | 3 | ✅ | Icon + label per item; `@lqz/chat-ui/Rail` |
| Change / remove profile picture (customers and agents) | 3 | ✅ | `ProfilePhoto` in the account menus and chat details; browser crops to 256 px; survives Google sign-in; migration 0010, [profile-v1](api/profile-v1.md) |
| Gallery management (categories + photo upload) | 3 | ✅ | Inbox rail item; create/rename/reorder/delete categories, upload/move/delete photos, **text under each photo** (“Add text”, ≤ 500 chars; shown in the customers’ grid and viewer, migration 0008), **optional link per photo** (text shown + http(s) address, opens in a new tab, migration 0009), **who sees each photo** (everyone, or only customers picked by name/email; others never see it — migration 0011), confirm dialogs |
| Settings page: delete chat history older than 3 / 6 / 12 / 24 months (one limit for all chats; off by default) | 5 | ✅ | Inbox rail item (phones: account menu); typed confirmation to turn on or shorten; hourly job deletes messages + their files; [settings-v1](api/settings-v1.md), migration 0012 |
| Live wins banner: agents post who won how much on which game (Live page, rail; phones: account menu); player field searches customers, game field searches the website's games (Mino) and past wins; delete with confirmation; Settings switch (off by default); website shows the newest 20 in a scrolling strip above the header | 5 | 🟡 | [live-wins-v1](api/live-wins-v1.md), migration 0013; Go integration test written but not yet run; not checked in a browser |
| Quiet players: customers whose own last message is older than 7 / 15 / 30 / 60 / 90 days (15 replaced 14 on 2026-12-07) (agent replies don't count; never-wrote customers not listed), most recently quiet first, with count, online dot and **Open chat**; rail item **Quiet** → `/quiet?days=`; phones: account menu | 5 | 🟡 | `GET /api/agent/customers/quiet` ([agent-v1](api/agent-v1.md)), no migration; Go integration test written but not yet run (the test DB was unreachable from the dev tool's sandbox); SQL checked by hand in a rolled-back transaction; not checked in a browser |
| Message quiet players: tick players quiet for 15+ days on the Quiet page (web and team app), pick **Chat message** or **Email**, write once (`{name}` = their name), send to up to 50. Each player at most once every 15 days per channel; unsubscribed players are never emailed. **Saved messages** (use, save, change, delete) | 5 | 🟡 | [outreach-v1](api/outreach-v1.md), migration 0020. Go integration tests (rules, cooldown, email queue + retries, unsubscribe, templates) pass on PostgreSQL; SMTP checked against a local test server. **Email is off** until an SMTP provider is set up ([OPERATIONS.md](OPERATIONS.md) "Email"). Not checked in a browser or on the phone |
| Export page (web inbox, rail **Export**; not on phones): dashboard, visitors (7 / 30 / 90 days) and the customer list as CSV for Excel / Google Sheets | 5 | 🟡 | [export-v1](api/export-v1.md). Customer file from the API (logged, 5 / min); the others built in the browser. Tested (CSV shape, formula guard, customer rows); not checked in a browser |
| Dashboard (stats) | 3 | ✅ | Rail item → `/dashboard`: people who texted us today / this week / this month vs the same point of the previous period, new customers, messages in/out, waiting now, 30-day daily chart, busiest hours, median first reply, team this week. `GET /api/agent/stats` ([stats-v1](api/stats-v1.md)); viewer's time zone |
| Visitors page: how many people visit the website, country, device, browser, system, source, top pages; whether customers text from the website or the app | 5 | ✅ | Rail item (phones: account menu) → `/visitors`, last 7 / 30 / 90 days. Country is estimated from the browser's time zone; counts start when deployed. [visitors-v1](api/visitors-v1.md), migration 0018 |
| Customer list + profiles | 5 | ⬜ | |
| Internal notes on customers | 5 | ✅ | “Team note” in the customer panel and the **Note** button in the conversation header (dot when a note exists); never sent to customers. Shows who edited it and when ([api/notes-v1.md](api/notes-v1.md)) |
| Scam alert on customers | 5 | ✅ | Agents mark a customer as a scammer (optional reason) in the panel or the header **Note** button; name turns red with a SCAM badge in the list, header and panel, plus a red strip in the thread. Agents only; migration 0007 |
| Customer nicknames | 5 | ✅ | Team only; shown in the list, thread header and panel with the real name beside it; searchable |
| Customer's own note (visible to the team) | 5 | ✅ | “Note for the team” from the **Note** button in the website chat header (and the details panel); read-only in the inbox |
| Labels / tags on conversations | 5 | ⬜ | |
| Customer suspension | 5 | ⬜ | |
| Session revocation | 5 | ⬜ | |
| Audit logs | 5 | ⬜ | |
| Admin account protection | 5 | ⬜ | Allowlist, 2-step on sensitive actions, audit |
| Confirmation dialogs for destructive actions | 3+ | ⬜ | |
| Agent notifications (new conversation / message) | 3 / 6 | 🟡 | In-tab title count + opt-in system notifications ✅; push in 6 |
| Settings | 5 | ⬜ | |

## CMS (Mino)

| Feature | Phase | Status | Notes |
|---|---|---|---|
| Mino audit | 0 | ✅ | [MINO_AUDIT.md](MINO_AUDIT.md) |
| Content model for the site | 7 | ⬜ | |
| Website reads published content server-side | 7 | ⬜ | Read-only token, never in browser |
| Mino media on DigitalOcean Spaces | 7 | ⬜ | |

## Platform / production

| Feature | Phase | Status | Notes |
|---|---|---|---|
| Monorepo (bun workspaces) | 1 | ✅ | |
| Docker dev DB (`compose.yaml`, port 5434) | 2 | ✅ | |
| Migrations at startup | 2 | ✅ | |
| Health/readiness checks, JSON logs, request IDs | 2 | ✅ | |
| Graceful shutdown | 2 | ✅ | |
| Rate limiting | 2 | ✅ | |
| Dockerfiles (web, api) | 2 / 8 | 🟡 | api ✅ (22 MB, non-root); web in phase 8 |
| CI (lint, typecheck, tests) | 8 | ⬜ | |
| Dokploy deployment on DigitalOcean VPS | 8 | ⬜ | |
| HTTPS | 8 | ⬜ | Traefik via Dokploy |
| Automated backups + restore drill | 8 | ⬜ | |
| Monitoring + alerting | 8 | ⬜ | |
| Security testing | 8 | ⬜ | |
| Customer app (Expo, Android) | 9 | 🟡 | Sign-in, chat with offline queue, attachments, gallery, rules & games, live wins list with player pictures, note in the chat header, account, forced update; files in a chat open in another app; main flows checked on an emulator; on the phone games and gallery |
| Customer app alerts while it runs (chime, vibration, notifications, switches) | 9 | 🟡 | No Firebase; checked on an emulator, not yet on the phone |
| Push to closed apps (Android, both apps) | 6 / 9 | 🟡 | Built and tested against a fake Firebase; needs the owner's Firebase project, then a check on the phone |
| Team app alerts (chime, vibration, notifications, switches) | 9 | 🟡 | Notifications and their tap checked on an emulator, not yet on the phone |
| Unread count on the app icon (both apps) | 9 | 🟡 | Push carries it (`badge`), apps update it while open and clear it on sign-out. Team: conversations with unread; customer: unread messages. API tested; not yet checked on a phone. Shows a number only on launchers that support it (e.g. Samsung); others show a dot |
| Team app (Expo, Android) | 9 | 🟡 | Step 10: inbox, replies, dashboard, gallery, quiet players, live wins, chat history limit, devices, app lock; main flows checked on an emulator; on the phone only sign-in and the tabs |
| Team app: Dashboard **Chats \| Visitors** switch (visitors, first-time visitors, page views, per day, countries, texting from website or app, devices, sources, top pages, browsers, systems; 7 / 30 / 90 days) | 9 | 🟡 | Same API as the web Visitors page ([visitors-v1](api/visitors-v1.md)); `src/dashboard/Visitors.tsx`. Typecheck and lint pass; not checked on an emulator or phone. Country names fall back to the 2-letter code where the phone's JavaScript engine has no country names |
| Team app: hidden **vault** — hold the Inbox title for 3 s, enter the team's vault PIN (4–12 digits, set by the first agent), read / add / edit / delete shared notes; locks when you leave the screen or the app goes to the background | 9 | 🟡 | [vault-v1](api/vault-v1.md), migration 0021. PIN stored as a PBKDF2 hash, 5 wrong PINs per agent per 15 min, 15-min token bound to the session. Go integration tests pass; **not encryption** (readable in the database); forgotten PIN = reset that deletes the notes ([OPERATIONS.md](OPERATIONS.md) "Vault PIN"). Not checked on an emulator or phone; no web inbox vault |
| **Payout tag** (player: up to 5 tags, each a name + optional QR/screenshot, from Profile menu and chat header) and **Cashout** (agents: put a player in cashout with an amount and note, clear it; Cashout tab with Pending / Cleared and a pending badge; tag + cashout controls in the customer panel) | 3 | 🟡 | [cashout-v1](api/cashout-v1.md), migration 0022. Go integration tests + schema/amount unit tests pass; web and inbox build and typecheck. **Not checked in a browser.** No currency shown (none stated). Lists refetch every 15 s (no socket event). Several tags per player (max 5, owner 2026-12-09). Also in both phone apps: customer app (Account card + chat-header Tag button, bottom sheet) and team app (Cashout chip in the Inbox views, tags + cashout on the customer sheet). **Mobile screens only typechecked, not run on a device** |
| API bearer sessions for the apps (CSRF/WebSocket rules, sliding mobile sessions) | 9 | ✅ | `docs/api/chat-v1.md` "Auth" |
| Sockets closed when their session expires | 2/9 | ✅ | Re-checked at expiry; a renewed mobile session keeps its socket |
| Phone Google sign-in (handoff code + PKCE, no new Google client) | 9 | ✅ | API only; the app screens come in step 8 |
| Account deletion (customers; website control + API) | 9 | ✅ | `docs/api/profile-v1.md`; inbox drops the conversation live |
| Signed-in devices list + per-device sign-out | 9 | ✅ | API + inbox Settings; team app in step 10 |
| Password change signs out all agent-login devices | 9 | ✅ | PBKDF2 fingerprint checked at start-up |
| App minimum version / forced update (`/api/app/config`) | 9 | ✅ | Owner sets *oldest version allowed* in Mino's App downloads (env `MOBILE_MIN_VERSION_*` is a floor; a value above the uploaded APK is ignored). Customer app's update screen has a **Download update** button; team app points to the inbox Download page. Not yet checked on a device |
| Public CMS JSON for the apps (`/content/site.json`, `rules.json`, `games.json`) | 9 | ✅ | `docs/api/cms-v1.md`; last-good fallback, 503 when none |

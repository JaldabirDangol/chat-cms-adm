# Feature catalogue

Every feature requested for the platform, which phase delivers it, and its status.
Status: ✅ done · 🟡 in progress · ⬜ planned · ➖ dropped (with reason).

Phases are defined in [PLAN.md](PLAN.md) and detailed in [phases/](phases/).

## Customer website

| Feature | Phase | Status | Notes |
|---|---|---|---|
| Home page (hero, intro, how it works, updates, closing CTA) | 1 | ✅ | Draft copy in `apps/web/src/content/site.ts` |
| About page | 1 | ✅ | |
| Contact page | 1 | ➖ | Replaced by the Chat page — support happens in chat |
| Chat page (`/chat`) | 2 | ✅ | |
| Responsive navigation (desktop + full-screen mobile menu) | 1 | ✅ | |
| Logo / brand mark | 1 | ✅ | Crown mark, designed by us (no existing assets) |
| Footer | 1 | ✅ | |
| 404 page, skip link | 1 | ✅ | |
| CMS-powered content (Mino) | 7 | ⬜ | Content model decided later |
| Persistent chat launcher on every page | 3 | ✅ | Floating link to `/chat` with unread badge; expandable panel not built |
| SEO meta, sitemap, Open Graph | 8 | ⬜ | |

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
| Browser notifications while tab is open but hidden | 2 | 🟡 | Logic unit-tested; not yet checked in a real browser |
| Full-screen mobile chat, safe-area + keyboard handling | 2 | ✅ | |
| Typing indicators | 3 | ✅ | Both directions, ephemeral |
| Online/offline presence of agents | 3 | ✅ | “Support online / away” in the chat header |
| Read receipts (delivered / seen) | 3 | ✅ | “Seen” both sides; forward-only markers |
| Unread counts (server-side) | 3 | ✅ | |
| Image uploads + previews | 4 | ⬜ | DigitalOcean Spaces, private |
| File attachments | 4 | ⬜ | |
| Emoji picker | 3 | ✅ | Custom, curated, keyboard accessible, no library |
| Secure attachment access (signed, short-lived URLs) | 4 | ⬜ | |
| Message types (text, image, file, system) | 4 | ⬜ | |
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
| Filters: All / Unassigned / Assigned to me | 3 | ✅ | + Closed, counts, search, infinite scroll |
| Reply with minimal interaction (keyboard-first) | 3 | ✅ | j/k, Enter, e, a, Esc |
| Conversation assignment | 3 | ✅ | Picker + auto-assign on reply |
| Open / closed conversation status | 3 | ✅ | Customer message reopens |
| Multiple support agents | 3 | 🟡 | Shared inbox, presence, other agents’ names; two-agent browser E2E pending |
| Customer list + profiles | 5 | ⬜ | |
| Internal notes on customers | 5 | ⬜ | Never visible to customers |
| Labels / tags on conversations | 5 | ⬜ | |
| Saved replies | 5 | ⬜ | |
| Team management + roles/permissions | 5 | ⬜ | owner · admin · agent |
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
| Mobile app (Expo) | 9 | ⬜ | |

# Project plan — Lucy Queen Zone

**Lucy Queen Zone** is a gaming **support** business. The platform:

- **Customer website** (`apps/web`) — brand site whose main job is getting players into chat.
- **Support chat** — Messenger / Meta Business Suite style: customers sign in with Google and
  have one ongoing conversation with the support team.
- **Agent dashboard** (`apps/admin`) — shared inbox for the support team.
- **Mino CMS** — the existing CMS, kept as a separate service, for website content.

Principle: **modular monolith** — one Go backend with clearly separated modules. No
microservices, no infrastructure until there is a demonstrated need.

Document map: [README.md](README.md) · Current state: [STATUS.md](STATUS.md)

---

## 1. Technology stack

| Layer | Technology | Status |
|---|---|---|
| Customer website | TanStack Start (React 19, TypeScript) | in use |
| Agent dashboard | TanStack Start | planned (phase 3) |
| Package manager / repo | bun workspaces monorepo | in use |
| Backend | Go 1.26 | in use |
| Routing | chi v5 | in use |
| Real-time | WebSockets (`coder/websocket`), in-memory hub | in use |
| Database | PostgreSQL 17 | in use |
| Queries | sqlc + pgx v5 | in use |
| Customer auth | Sign in with Google (OIDC, code flow + PKCE), server sessions | in use |
| Agent auth | Google + email allowlist (DB-managed team in phase 5) | in use |
| Validation | Zod (frontend), Go validation (backend) | in use |
| Styling | Tailwind CSS v4 + design tokens | in use |
| Frontend data | TanStack Query | in use |
| File storage | DigitalOcean Spaces (S3), private bucket + signed URLs | phase 4 |
| Push | Web Push (VAPID) + service worker | phase 6 |
| Deployment | Docker, Dokploy, one DigitalOcean VPS | phase 8 |
| Mobile | React Native + Expo | phase 9 |
| Cache / broker | none — PostgreSQL `LISTEN/NOTIFY` only if we scale out | deferred |

Why each choice was made: [DECISIONS.md](DECISIONS.md).

## 2. Architecture

See [architecture/OVERVIEW.md](architecture/OVERVIEW.md) (system, modules, request flows),
[architecture/REALTIME.md](architecture/REALTIME.md) (messaging and reliability),
[architecture/DATA_MODEL.md](architecture/DATA_MODEL.md) (database across all phases).

## 3. Phases

Order changed from the original brief: website first (it only depended on existing Mino), then
backend + Google sign-in + chat together (they are one vertical slice). Each phase has its own
file with scope, tasks, tests and "done when".

| # | Phase | Status | Deliverable |
|---|---|---|---|
| 0 | [Mino audit](phases/00-mino-audit.md) | ✅ done | Integration proposal |
| 1 | [Customer website](phases/01-web.md) | ✅ mostly done | Brand site: Home, About, Chat entry |
| 2 | [Backend, Google sign-in, chat foundation](phases/02-chat-foundation.md) | 🟡 in progress | Reliable real-time text chat, customer side |
| 3 | [Agent inbox](phases/03-agent-inbox.md) | ⬜ | `apps/admin`: Business-Suite-style inbox, replies, assignment |
| 4 | [Rich messaging](phases/04-rich-messaging.md) | ⬜ | Typing, presence, receipts, unread, attachments, emoji, launcher |
| 5 | [Admin management](phases/05-admin-management.md) | ⬜ | Customers, notes, labels, team & roles, suspension, audit log |
| 6 | [Notifications](phases/06-notifications.md) | ⬜ | Web push, email when offline, preferences |
| 7 | [CMS integration](phases/07-cms-integration.md) | ⬜ | Website content from Mino |
| 8 | [Production](phases/08-production.md) | ⬜ | Dokploy, HTTPS, backups, monitoring, CI, security testing |
| 9 | [Mobile app](phases/09-mobile.md) | ⬜ | Expo app on the same backend |

Full feature list with status: [FEATURES.md](FEATURES.md).

## 4. Repository structure

```
chat-cms-site/
├── CLAUDE.md            # entry point for AI sessions: rules + where things are
├── compose.yaml         # dev PostgreSQL (port 5434)
├── package.json         # bun workspaces + root scripts
├── apps/
│   ├── web/             # customer website + chat (TanStack Start)
│   ├── api/             # Go backend
│   ├── admin/           # agent dashboard            (phase 3)
│   └── mobile/          # Expo app                   (phase 9)
├── packages/            # only when code is actually shared (phase 3: ui, api-client)
├── infrastructure/      # dokploy, backups            (phase 8)
└── docs/
```

Mino is **not** in this repo; it keeps its own repository (`~/jaldabir/work-repo/mino`) and deploy.

## 5. Cross-cutting standards

| Topic | Document |
|---|---|
| Visual design, tokens, components, motion | [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), [design/UI_SPECS.md](design/UI_SPECS.md) |
| Messaging reliability | [architecture/REALTIME.md](architecture/REALTIME.md) |
| Security | [SECURITY.md](SECURITY.md) |
| Testing | [TESTING.md](TESTING.md) |
| Deployment & operations | [OPERATIONS.md](OPERATIONS.md) |
| API contracts | [api/](api/) |

## 6. Development rules

1. Complete one phase before starting the next.
2. Review existing code before replacing anything.
3. Every database change gets a migration. Migrations are never edited after merge.
4. Every API endpoint gets validation and authorization.
5. Chat messages are persisted before any acknowledgement or broadcast.
6. Never expose private attachment URLs, tokens or credentials.
7. Every phase ships working functionality **and** tests ([TESTING.md](TESTING.md)).
8. Keep documentation updated in the same change as the code — especially
   [STATUS.md](STATUS.md) and [FEATURES.md](FEATURES.md).
9. Avoid unnecessary dependencies; justify new ones in [DECISIONS.md](DECISIONS.md).
10. No infrastructure until there is a demonstrated need.
11. No invented business information, statistics, testimonials, contact details or imagery.
12. No placeholder functionality presented as finished — don't show buttons that don't work.
13. API contract changes: update `docs/api/*.md` first, then both sides.

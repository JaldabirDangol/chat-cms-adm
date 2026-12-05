# Phase 0 — Mino audit (first pass)

Source inspected: `~/jaldabir/work-repo/mino` (read-only; nothing changed).
Status: **first pass — awaiting approval of the integration proposal.**

## Existing stack

| Area | What Mino uses |
|---|---|
| Language | Go 1.26 |
| Router | chi v5 |
| Database | PostgreSQL 14+, pgx v5 (hand-written SQL, no sqlc) |
| Migrations | Embedded, versioned, advisory-locked, run at startup (`internal/db/migrations`) |
| Admin UI | Server-rendered Go templates, HTMX, Alpine.js, Tailwind/DaisyUI, TipTap |
| Markdown | goldmark |
| Storage | Local disk or S3-compatible (own SigV4 signer) — works with DigitalOcean Spaces |
| Deploy | Single Docker image (~28 MB) + `postgres:17` via docker-compose |
| Node | Only to rebuild admin assets; not needed at runtime |

## Architecture

Already a modular monolith — the same principle we chose. Packages: `config`, `db`, `sites`,
`schema`, `content`, `media`, `sanitize`, `auth`, `users`, `apitokens`, `settings`, `api`,
`admin`, `server`. Services hold logic; `api` and `admin` are thin HTTP layers.

## Database design

```
sites ─┬─< content_types ─< entries ─┬─< relations >── entries
       │                             └─< media_links >── media
       ├─< media
       ├─< api_tokens
       ├─< public_permissions
       └─< site_members >── admin_users ─< sessions
                 roles ─< role_permissions
content_types ─< content_type_history;  settings
```

Content types are rows (fields in JSONB); entries store values in JSONB. Schema changes never
`ALTER TABLE`. Draft/publish via `published_at`.

## Authentication

- **Admin users only** (CMS editors). No concept of customers.
- Argon2id passwords; random 256-bit session token in HttpOnly cookie, only SHA-256 stored;
  idle + absolute expiry; CSRF token + Origin check; per-IP/email login throttling (in memory).
- API: per-site Bearer tokens (`read-only`, `full-access`, `custom`) or opt-in public read.

## CMS capabilities

Multi-site; Content-Type Builder (12 field types, relations, validation); Content Manager with
drafts/publishing; media library; roles (Site Admin, Editor, Author, custom);
Strapi-style REST API with filters, sort, pagination, field selection, populate.

Out of scope in Mino: webhooks, i18n, GraphQL, real-time.

## Reusable for the platform

| From Mino | Reuse how |
|---|---|
| REST content API | Website reads pages/sections/media directly |
| Media / S3 storage | Point Mino at DigitalOcean Spaces for CMS media |
| Auth patterns (Argon2id, hashed sessions, CSRF, throttling) | Re-implement the same patterns in the new backend for customers and agents |
| Migration runner approach | Same style in `apps/api` (or a small library) |
| Conventions (chi, pgx, slog-style logging, security headers) | Align the new backend with them |

Not reusable: admin UI (HTMX/DaisyUI, different stack and look from the new admin).

## Technical debt / risks noticed

- Login rate limiter is in-memory — fine for one instance, which is our plan.
- First-visit setup page lets anyone claim the install until an account exists — must complete
  setup immediately on deploy.
- `MINO_CORS_ORIGINS` defaults to `*` — restrict in production (moot if we only call Mino
  server-side).
- No webhooks — the website cannot be told when content is published; it must fetch on
  request (or short revalidation). Acceptable at our scale.
- A `.env` file exists in the Mino folder — keep it out of any shared archive/repo.

## Integration options

| Option | Summary | Verdict |
|---|---|---|
| A. Independent service, API integration | Mino runs as its own container + DB; website fetches published content server-side with a read-only token | **Recommended** |
| B. Shared database | Platform backend reads Mino tables directly | Rejected — couples us to Mino's internal JSONB schema |
| C. Merge Mino into the platform backend | One Go binary | Rejected for now — large rewrite, no demonstrated need |

## Recommended architecture

- Mino: separate Dokploy service, its own PostgreSQL database (can share the PostgreSQL
  *server* with the platform to save memory, but a separate database).
- Website: TanStack Start server functions call `GET /api/{site}/...` with a **read-only token
  kept on the server** — never shipped to the browser.
- Customer/agent identity lives in the new Go backend, not in Mino. Mino users stay CMS editors.
- New Go backend follows Mino's conventions (chi, pgx, migrations at startup) plus sqlc.

# CMS contract v1 — what the website reads from Mino

**All website copy comes from Mino** (owner's request 2026-12-06). Mino is a separate service
(see [../MINO_AUDIT.md](../MINO_AUDIT.md)). Change this file first, then
`scripts/cms/content-types.json` (run `scripts/cms/setup.ts`) and `apps/web/src/lib/cms/`.

What stays in code: navigation labels and routes, the logo artwork, system messages
(404, "could not be loaded"), and chat UI controls. Agent-managed data (gallery photos,
chat) lives in the platform API, not Mino. `SUPPORT_NAME` (the team name customers see in
chat) is API config.

## Access

- Mino site slug: **`lqz`**.
- A **read-only API token** of that site, used only by website server functions
  (`apps/web/src/lib/cms/*.functions.ts`). Env in `apps/web/.env`: `MINO_URL`, `MINO_SITE`,
  `MINO_TOKEN`. Never `VITE_`-prefixed; the build is checked so the Mino code is not in
  `dist/client`.
- Public API access stays **off** in Mino (anonymous requests get 403).

## Loading and failure

- The root route loads all site content once (`getSiteContent`, 11 parallel requests) and
  pages read it with `useSite()`. The server caches it for **30 s**, so edits in Mino show up
  within about half a minute. The Rules list is loaded by `/rules` itself.
- Responses are validated with Zod. Any failure (Mino down, token wrong, a page entry
  missing, unexpected shape) → the server keeps serving the **last good content**. If it
  has none yet (fresh start while Mino is down), the site shows a "could not be loaded"
  page instead of half a site. Content is never invented or hard-coded as a fallback.
- Links from Mino are checked: update links must be `http(s)`, contact links `http(s)`,
  `mailto:` or `tel:`; anything else is dropped.
- All text fields are **plain text** (Long Text, not Rich Text): the website never renders
  HTML from the CMS. In Long Text, a blank line starts a new paragraph.

## Content types

Definitions: [`scripts/cms/content-types.json`](../../scripts/cms/content-types.json).
Single types have no draft step (saving publishes). Collections use draft & publish and,
except Update, are ordered by `position` (lower first).

| Type (API id) | Kind | Used on | Fields |
|---|---|---|---|
| `site-info` | single | every page | name, shortName, tagline (footer), description (meta) |
| `home-page` | single | `/` | hero (eyebrow, heading — one line per line, text, two button labels), intro (label, heading, body), steps label/heading, updates label/heading/empty title/empty text, closing (label, heading, text, button) |
| `about-page` | single | `/about` | heading, lead, storyLabel, body, valuesLabel, closingHeading, closingCta |
| `rules-page` | single | `/rules` (Rules & Games) | heading, lead, listLabel, empty, closingHeading, closingCta, rulesTab, gamesTab, gamesLabel, gamesEmpty |
| `gallery-page` | single | `/chat/gallery` | heading, lead, empty |
| `chat-page` | single | `/chat` | signInHeading, signInText, emptyThread, offlineHeading, offlineText |
| `steps` | collection | `/` how it works | title, summary, position |
| `values` | collection | `/about` | title, summary, position |
| `updates` | collection | `/` latest updates (6 newest by `date`) | title, summary, date, link (optional) |
| `chat-notes` | collection | chat details panel | title, summary, position |
| `contact-channels` | collection | footer | label, value (shown), href, position — only real channels |
| `rules` | collection | `/rules` Rules tab | title, details (optional), position |
| `games` | collection | `/rules?tab=games` | name, image (media, images only, required), summary (optional, ≤ 120), position |

Games: `GET /api/lqz/games?sort=position:asc&populate=image&fields=name,summary,position&pagination[pageSize]=100`;
games without a name or an `http(s)` image are skipped. Images are loaded by the browser
straight from Mino's media URL (Spaces/CDN in production).

Rules request:

```
GET /api/lqz/rules?sort=position:asc&fields=title,details,position,updatedAt&pagination[pageSize]=100
Authorization: Bearer <read-only token>
```

## Setting up a Mino site

```bash
MINO_URL=http://127.0.0.1:1338 MINO_ADMIN_EMAIL=… MINO_ADMIN_PASSWORD=… bun scripts/cms/setup.ts
```

Creates/updates the types and fills **empty** types with `scripts/cms/seed.json` (the former
draft copy). Existing content is never overwritten; schema changes that would delete data
are refused. Then create a read-only API token for the website in Mino.

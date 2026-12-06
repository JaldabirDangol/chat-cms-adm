# Phase 7 — CMS integration (Mino)

Status: 🟡 website content done (2026-12-06): all copy from Mino. Left: Mino media on
DigitalOcean Spaces, production setup, optional FAQ in chat.

## Done

- **Rules page** `/rules` from Mino collection `rule` ([../api/cms-v1.md](../api/cms-v1.md)):
  server function + read-only token (`apps/web/src/lib/cms/`), Zod validation, last-good
  fallback, honest empty / unavailable states. Unit tests in `src/lib/cms/rules.test.ts`;
  build checked: no Mino token code in `dist/client`.
- **All site copy from Mino** (2026-12-06): 6 single types + 5 collections + rules
  ([../api/cms-v1.md](../api/cms-v1.md)); root loader + `useSite()`; 30 s cache, last-good,
  "could not be loaded" page; `scripts/cms/setup.ts` creates types and seeds empty ones.
  Tests: `src/lib/cms/site.test.ts` (seed matches schemas, mapping, unsafe links dropped,
  missing page fails whole load, TTL cache, last good, shared in-flight request).
- Dev Mino: `bun run dev:mino` → http://127.0.0.1:1338/admin (site `lqz`), see DECISIONS.

## Scope

- Define Mino content types for the site (draft: site settings, home, about, updates, FAQ).
- Website server functions fetch published content with a **read-only token kept server-side**.
- Zod validation of Mino responses; fallback to last good content / honest empty state when
  Mino is down.
- Replace `apps/web/src/content/site.ts` draft copy with CMS content.
- Mino media on DigitalOcean Spaces.
- Optional: FAQ/help articles surfaced in chat before a customer writes.

## Tests

Schema validation, Mino-down behaviour, token never in client bundle (build output check).

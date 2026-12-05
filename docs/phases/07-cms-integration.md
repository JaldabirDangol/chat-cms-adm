# Phase 7 — CMS integration (Mino)

Status: ⬜ planned. Content model to be decided with the owner.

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

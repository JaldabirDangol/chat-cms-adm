# Phase 8 — Production

Status: 🟡 build artifacts done (Dockerfiles, CI); hosting, domain, backups and monitoring not started. Details: [../OPERATIONS.md](../OPERATIONS.md), [../SECURITY.md](../SECURITY.md).

## Scope

- Dockerfiles for web/admin (api already has one); Dokploy services on one DigitalOcean VPS.
- Domain + HTTPS (Traefik), `/api` path routing with WebSocket support, HSTS.
- Production env: `DEV_LOGIN=false`, `LOG_FORMAT=json`, `TRUST_PROXY=true`, Google client for
  the real domain.
- PostgreSQL with persistent volume; nightly backups to Spaces; restore drill.
- Monitoring: uptime checks on `/healthz`/`/readyz`, alerts, log retention.
- CI: lint, typecheck, tests (with PostgreSQL), `govulncheck`, image builds.
- Security testing checklist (SECURITY.md), load test of sockets and sends.
- Privacy: retention policy, data deletion/export procedure.
- SEO meta, sitemap, Open Graph images. ✅ 2026-12-08 (`apps/web/src/lib/seo/`; set `SITE_URL` in production).

## Progress

- [x] `apps/web/Dockerfile`, `apps/admin/Dockerfile` (build context = repo root; installs only the
  app's workspace; server bundled → no `node_modules` in the image; non-root; `/healthz`).
  Root `.dockerignore` keeps `.env` files, `node_modules`, `dist`, `.git` out of the context.
- [x] `.github/workflows/ci.yml`: bun test / typecheck / Biome / build per workspace; api
  `make test` against a PostgreSQL 17 service, `make vet` (vet + gofmt), `govulncheck`;
  docker builds of the three images (no push).
- [ ] Dokploy services, domain + HTTPS, `/api` + WebSocket routing (domain is an open owner question).
- [ ] Production env and Google OAuth client for the real domain.
- [ ] Backups + restore drill, uptime checks/alerts, security checklist, load test, privacy, SEO.

## Done when

The platform runs on the real domain over HTTPS, survives a deploy without losing messages,
backups are restorable, alerts work, and the security checklist passes.

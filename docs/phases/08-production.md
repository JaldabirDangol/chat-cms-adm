# Phase 8 — Production

Status: ⬜ planned. Details: [../OPERATIONS.md](../OPERATIONS.md), [../SECURITY.md](../SECURITY.md).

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
- SEO meta, sitemap, Open Graph images.

## Done when

The platform runs on the real domain over HTTPS, survives a deploy without losing messages,
backups are restorable, alerts work, and the security checklist passes.

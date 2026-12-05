# Phase 0 — Mino audit

Status: ✅ **done** (first pass, 2026-12-05). Full report: [../MINO_AUDIT.md](../MINO_AUDIT.md).

**Outcome:** Mino (`~/jaldabir/work-repo/mino`) is a self-contained Go + chi + pgx headless CMS
with a REST API and per-site read-only tokens. It stays an **independent service**; the website
reads published content server-side (phase 7). Mino users are CMS editors only — customer and
agent identity lives in the platform API.

**Open:** Mino content model for the website (decided in phase 7).

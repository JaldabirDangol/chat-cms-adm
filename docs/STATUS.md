# Status — handoff

**Read this first when resuming work.** Update it at the end of every working session.

_Last updated: 2026-12-05_

## Where we are

| Phase | State |
|---|---|
| 0 Mino audit | ✅ done |
| 1 Customer website | ✅ Home, About, Chat entry; draft copy; logo designed by us |
| 2 Backend + Google sign-in + chat | 🟡 built, tested, verified end to end locally — see open items |
| 3+ | ⬜ not started |

Feature-level status: [FEATURES.md](FEATURES.md).

## What exists

- `apps/web` — TanStack Start site + `/chat` (Messenger-style, outbox, catch-up, notifications).
  52 unit tests.
- `apps/api` — Go chat API (Google OIDC, dev login, sessions, conversations, messages,
  WebSocket hub, reliability). Unit + integration tests on real PostgreSQL, race detector.
- `compose.yaml` — dev PostgreSQL on **127.0.0.1:5434**.
- Docs: plan, architecture, realtime, data model, security, testing, operations, decisions,
  UI specs, API contract, one file per phase.

## Verified on 2026-12-05 (real API + web via proxy)

Delivery ~10 ms both ways · retry with same `clientId` returns the same message, one event ·
`after` catch-up exact · cross-origin POST 403 · customer on agent endpoint 403 · browser test
desktop + mobile: sign in, send, live agent reply, focus kept, no overflow.

## Open items (next steps, in order)

Current focus (owner's request): **the website**.

1. Push to GitHub once the remote is added (`git remote add origin <url>`).
2. **Google OAuth client** — owner creates it (steps in `apps/api/README.md`); then test real sign-in.
3. Close sockets when a session expires (only logout does today).
4. Browser-check failed-message Retry/Delete and real system notifications; real phone keyboard test.
5. Decide Enter-to-send on mobile (currently sends).
6. Then **phase 3 — agent inbox** ([phases/03-agent-inbox.md](phases/03-agent-inbox.md)).

## Changed 2026-12-05 (late)

- **Agent inbox sign-in is email + password only** (one shared login from `AGENT_LOGIN_EMAIL` /
  `AGENT_LOGIN_PASSWORD`, see DECISIONS). Customers still use Google only.
- `bun run dev:all` starts API + website + inbox (`scripts/dev-all.sh`).
- **Dev machine:** Docker networking stopped working after the kernel 7.0 upgrade (host can't
  reach any container). Workaround in use: the API's local `.env` points at the native
  PostgreSQL 16 on **5432** (role/db `lqz`); `TEST_DATABASE_URL` can use it too. Switch back to
  5434 once Docker works (boot kernel 6.18 or a fixed kernel/Docker).
- Google OAuth client is now set; it still needs both redirect URIs registered in Google Cloud.

## Waiting on the owner

- Real content: which games, top-up options, prices, payment methods, business details
  (owner will provide later; business = game top-ups).
- Real contact/social channels (none are shown until provided).
- Agent email addresses for `AGENT_EMAILS`.
- Mino content model (phase 7).
- Domain name (phase 8).

## Local notes

- Dev DB contains test users/messages from E2E runs (`e2e-*@example.com`, `ui-*@example.com`,
  `agent@example.com`). Safe to wipe: `docker compose down -v` (deletes all dev data).
- Mino runs separately in Docker on :1337 (its own repo).

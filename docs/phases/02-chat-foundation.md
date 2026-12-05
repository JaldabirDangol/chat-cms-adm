# Phase 2 — Backend, Google sign-in, chat foundation

Status: 🟡 **built and verified locally** (2026-12-05). Remaining items below.

## Goal

A customer signs in with Google, opens `/chat`, and has a reliable, instant text conversation with
the support team. Agents can read and reply through the API (their UI is phase 3).

## Delivered

**Backend (`apps/api`)** — Go 1.26, chi, pgx + sqlc, `coder/websocket`
- Google OIDC (code + PKCE + state + nonce, plain net/http), dev login behind `DEV_LOGIN`.
- Hashed DB sessions in `lqz_session` cookie; logout revokes and closes sockets.
- Customer: auto-created single conversation, send, history (`before`), catch-up (`after`).
- Agent: list conversations, read, reply. Role from `AGENT_EMAILS`.
- Idempotent sends (`clientId`, race-safe), persist-before-ack, broadcast-after-commit.
- WebSocket hub: per-connection queues, overflow → close 1013, ping 25 s, idle 60 s.
- Origin CSRF check, rate limits, body limits, security headers, request IDs, JSON logs,
  `/healthz` `/readyz`, graceful shutdown, migrations at startup, Dockerfile (non-root).
- Tests: unit + integration against real PostgreSQL (per-test schema), race detector.

**Web (`apps/web`)** — `/chat` replaces Contact
- Sign-in panel (Google button when configured; dev sign-in when enabled; offline state).
- Messenger-style thread: grouping, day separators, timestamps, load older, new-messages pill.
- Composer: autosize, Enter/Shift+Enter, counter, focus kept.
- Persistent outbox (localStorage), optimistic UI, auto retry, failed → Retry/Delete.
- Catch-up on every (re)connect, dedupe by id / clientId, backoff reconnect.
- Connection status, opt-in browser notifications, unread count in title.
- 52 unit tests (schemas, merge/dedupe, outbox, timeline, unread, URLs).

## Verified end to end (real API + web via proxy, 2026-12-05)

- Customer → agent socket delivery ~10 ms; agent → customer ~9 ms.
- Same `clientId` retry → 200, same message id, one event only.
- `after` catch-up returns exactly the missing messages.
- Cross-origin POST → 403; customer on agent endpoint → 403.
- Browser (desktop 1440 + mobile 375): dev sign-in, send ×2, live agent reply, focus kept,
  no horizontal overflow.

## Remaining before phase 2 is closed

- [ ] Create a Google OAuth client and test real Google sign-in (see `apps/api/README.md`).
- [ ] Close sockets when a session **expires** (currently only on logout).
- [ ] Browser test of failed-message Retry/Delete UI and real system notifications.
- [ ] Real-device mobile keyboard check (iOS Safari, Android Chrome).
- [ ] Decide Enter behaviour on mobile (currently sends; Messenger mobile inserts a newline).
- [ ] Commit to git.

## How to run

See root [README](../../README.md#run).

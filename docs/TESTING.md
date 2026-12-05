# Testing

Rule: **every phase ships tests with its functionality.** A feature without tests is not done.

## Commands

| What | Where | Command |
|---|---|---|
| Web unit tests | `apps/web` | `bun test` |
| Web types | `apps/web` | `bun run typecheck` |
| Web lint/format | `apps/web` | `bun run check` |
| Web build | `apps/web` | `bun run build` |
| API tests (unit + integration) | `apps/api` | `make test` (needs `docker compose up -d db` and `TEST_DATABASE_URL`) |
| API vet / format | `apps/api` | `go vet ./...` · `gofmt -l .` |

## Levels

| Level | Tool | What it covers |
|---|---|---|
| Unit (Go) | `go test` | OIDC claim validation, redirect sanitising, validation, rate limiter, hub queue logic |
| Integration (Go) | `go test` + real PostgreSQL | HTTP handlers end-to-end through the router against a real DB: auth, authz, pagination, idempotency, WebSocket delivery |
| Unit (web) | `bun test` | Zod schemas, cache merge/dedupe, outbox, catch-up, unread, grouping/day separators, content invariants |
| Component (web) | `bun test` + Testing Library (when added) | Composer behaviour, empty/error states |
| End-to-end | Playwright (phase 3+) | Customer ↔ agent conversation across two browsers, reconnect, mobile viewport |
| Visual | Headless Chrome screenshots at 360/375, 768, 1440 | Layout, overflow, states |
| Load | `k6` or Go script (phase 8) | Concurrent sockets and sends, latency p95 |
| Security | See SECURITY.md | Authz, CSRF, headers, uploads |

No mocks of PostgreSQL in integration tests — use the real dev DB (separate test database).

## Reliability tests

Required for the chat ([architecture/REALTIME.md](architecture/REALTIME.md)):

- Same `clientId` sent concurrently N times → exactly one row; all responses share the id.
- Retry after a "lost" response → 200 with the original message.
- `after` catch-up returns exactly the missing messages in order; `hasMore` paging.
- Slow consumer → connection closed, not silently dropped.
- Logout closes the user's sockets.
- Message broadcast only after commit (a failed insert produces no event).
- Client: outbox survives reload; retries on `online`; 4xx marks failed; ack removes item;
  optimistic bubble replaced by `clientId`, no duplicates when event and response race.
- Ordering stable under rapid sends.

## Security tests

- Customer → agent endpoints = 403; agent → customer endpoints = 403; unauthenticated = 401.
- Customer cannot read another customer's messages by any parameter.
- Cross-origin POST / WebSocket upgrade = 403.
- Open-redirect attempts (`//evil.com`, `https://evil.com`, `/\evil.com`) rejected.
- Dev login 404 when disabled; refuses to start on https.
- Rate limits return 429.

## Per-phase "tests required"

| Phase | Must have |
|---|---|
| 1 Website | Content invariants, nav, build, screenshots at mobile + desktop |
| 2 Chat foundation | Everything in Reliability + Security above; web pure-logic tests |
| 3 Agent inbox | Inbox queries, assignment rules, E2E customer↔agent |
| 4 Rich messaging | Receipts monotonic, typing expiry, upload validation, signed-URL authz |
| 5 Admin | Permission matrix per role, audit log written for every sensitive action, suspension revokes sessions |
| 6 Notifications | Subscription lifecycle, no push when user is active, preference respect, retry on push failure |
| 7 CMS | Mino client schema validation, Mino-down fallback |
| 8 Production | Backup restore drill, load test, security checklist |

## CI (phase 8)

On every push: web typecheck + lint + test + build; API vet + test (with PostgreSQL service) +
`govulncheck`; Docker builds. Merge blocked on failure.

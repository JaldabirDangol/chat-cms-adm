# Lucy Queen Zone — chat API (`apps/api`)

Go backend for customer support chat: Google sign-in, sessions, one conversation per customer,
agent endpoints, and real-time delivery over WebSockets. The HTTP contract shared with
`apps/web` is [`docs/api/chat-v1.md`](../../docs/api/chat-v1.md) — change it first, then both sides.

Stack: Go 1.26, chi v5, pgx v5, sqlc, `github.com/coder/websocket`, PostgreSQL 17.

## Run locally

```sh
# 1. Database (PostgreSQL 17 on localhost:5434, from compose.yaml at the repo root)
docker compose up -d db          # or: cd apps/api && make db-up

# 2. Configuration
cd apps/api
cp .env.example .env             # DEV_LOGIN=true lets you sign in without Google

# 3. API on :8080 (migrations run automatically at startup)
make run                         # or from the repo root: bun run dev:api
```

The API reads environment variables only (no dotenv library). `make run` sources `.env`; to run by
hand: `set -a; source .env; set +a; go run ./cmd/api`.

In development the web dev server (`http://localhost:3000`) proxies `/api` — including the
WebSocket `/api/ws` — to `:8080`, so cookies are first-party and `PUBLIC_URL` stays
`http://localhost:3000`.

Quick check with dev login:

```sh
curl -c /tmp/lqz -H 'Origin: http://localhost:3000' -H 'Content-Type: application/json' \
  -d '{"email":"me@example.com","name":"Me"}' localhost:8080/api/auth/dev-login
curl -b /tmp/lqz localhost:8080/api/chat/conversation
```

## Environment

| Var | Default | |
|---|---|---|
| `DATABASE_URL` | required | `postgres://lqz:lqz@localhost:5434/lqz?sslmode=disable` in dev |
| `ADDR` | `:8080` | listen address |
| `PUBLIC_URL` | `http://localhost:3000` | website origin: CSRF/WebSocket origin check, cookie `Secure` flag (https), OAuth redirect URI |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | empty | Google sign-in disabled unless both are set |
| `AGENT_EMAILS` | empty | comma-separated; these accounts get the `agent` role (re-evaluated at every login) |
| `DEV_LOGIN` | `false` | enables `POST /api/auth/dev-login`; the API refuses to start if this is on and `PUBLIC_URL` is https |
| `SESSION_TTL` | `720h` | absolute session lifetime |
| `LOG_FORMAT` | `text` | `json` for production |
| `TRUST_PROXY` | `false` | use the right-most `X-Forwarded-For` as client IP (behind one reverse proxy) |

## Google sign-in setup

1. Google Cloud Console → *APIs & Services* → *OAuth consent screen*: configure an *External*
   app (scopes `openid`, `email`, `profile`), add yourself as a test user while in testing.
2. *Credentials* → *Create credentials* → *OAuth client ID* → *Web application*:
   - Authorized JavaScript origins: `http://localhost:3000`
   - Authorized redirect URIs: `http://localhost:3000/api/auth/google/callback`
   (In production use the real `PUBLIC_URL`, e.g. `https://example.com/api/auth/google/callback`.)
3. Put the client ID and secret in `.env` as `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` and restart.
   `GET /api/auth/config` then reports `"google": true`.

The flow is the OIDC authorization-code flow with PKCE (S256), `state` and `nonce` kept in a
10-minute HttpOnly cookie. The ID token comes straight from Google's token endpoint over TLS, so
its claims (`iss`, `aud`/`azp`, `exp`, `iat`, `nonce`, `email_verified`) are validated without
checking the signature, as allowed by OIDC Core §3.1.3.7 (see `internal/auth/google.go`).

## Make targets

| Target | |
|---|---|
| `make run` | run the API with `.env` |
| `make test` | `go test -race ./...` against the compose DB (`TEST_DATABASE_URL`) |
| `make vet` | `go vet` + gofmt check |
| `make sqlc` | regenerate `internal/db/sqlc` (install: `go install github.com/sqlc-dev/sqlc/cmd/sqlc@latest`) |
| `make db-up` | start the compose database |
| `make build` / `make docker` | static binary / distroless non-root image (`/api healthcheck` for container health) |

## Tests

```sh
docker compose up -d db
cd apps/api && make test
```

Database tests need `TEST_DATABASE_URL` and are skipped (with a message) without it. Each test
creates its own schema `test_<random>` in that database, runs the migrations and drops it at the
end, so development data is not touched.

## Layout

```
cmd/api/                 main: config, logging, migrations, graceful shutdown, healthcheck subcommand
internal/config          environment variables
internal/db              pool, embedded migrations (advisory lock), queries/*.sql → sqlc/ (generated, committed)
internal/auth            sessions (SHA-256 token hashes), Google OIDC, CSRF origin check, redirects, rate limiter
internal/users           users, roles (AGENT_EMAILS)
internal/chat            conversations, messages, idempotent sends, pagination (before/after)
internal/realtime        in-memory WebSocket hub
internal/httpx           JSON/error envelope, strict decoding (64 KB, unknown fields rejected), request IDs
internal/server          routes, middleware, thin handlers, Run (graceful shutdown)
```

Every schema change is a new file `internal/db/migrations/NNNN_description.sql`; migrations run
in order at startup under a PostgreSQL advisory lock.

## Reliability notes

- A message is committed before the HTTP response (the delivery acknowledgement) and before it is
  broadcast. Sends are idempotent on `(sender_id, client_id)`: `INSERT … ON CONFLICT DO NOTHING`
  and re-select, so concurrent retries yield one row.
- The WebSocket hub gives each connection a bounded queue (256 events). A client that falls behind
  is disconnected (1013) rather than silently missing events; clients catch up with `?after=`.
  Pings every 25 s, unresponsive sockets dropped after 60 s, writes time out after 10 s, sockets
  closed (1008) on logout.
- SIGTERM: stop accepting, close sockets with 1001, drain requests for up to 15 s, close the pool.
- The hub is in-memory, so run a **single instance**. To scale out, publish committed messages via
  PostgreSQL `LISTEN/NOTIFY` and let each instance's hub deliver to its own sockets.

# Lucy Queen Zone

Gaming support platform: customer website, real-time support chat (Sign in with Google,
Messenger-style), agent dashboard, and content from the existing **Mino CMS**.

> Status: phase 2 (chat foundation) built and verified locally. See [docs/STATUS.md](docs/STATUS.md).

## Run

Requirements: bun, Go 1.26, Docker.

```bash
bun install
docker compose up -d db     # PostgreSQL on 127.0.0.1:5434
bun run dev:api             # API on :8080 (in a second terminal)
bun dev                     # website on http://localhost:3000
```

Open http://localhost:3000/chat and use **Dev sign-in** (any email). To reply as support,
sign in as `agent@example.com` in another browser profile and use the agent API (the agent
inbox UI is phase 3). For real Google sign-in see [apps/api/README.md](apps/api/README.md).

## Checks

```bash
cd apps/web && bun test && bun run typecheck && bun run check && bun run build
cd apps/api && make test && go vet ./...
```

## Documentation

Everything is in [docs/](docs/README.md): plan, phases, features, architecture, real-time
reliability, data model, security, testing, operations, design system and decisions.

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

Also run the agent inbox: `bun run dev:admin` → http://127.0.0.1:3001.

Or start the API, website and agent inbox together with `bun run dev:all` (Ctrl+C stops all three;
the database must already be running).

- **Customers** (`/chat` on the website) sign in **only with Google** — set up the Google client
  first ([apps/api/README.md](apps/api/README.md#google-sign-in-setup)).
- **Agents** use the inbox link. In local development it also offers a collapsed
  "Developer sign-in" (e.g. `agent@example.com`); production builds never include it.

## Checks

```bash
cd apps/web && bun test && bun run typecheck && bun run check && bun run build
cd apps/api && make test && go vet ./...
```

## Documentation

Everything is in [docs/](docs/README.md): plan, phases, features, architecture, real-time
reliability, data model, security, testing, operations, design system and decisions.

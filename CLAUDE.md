# Lucy Queen Zone — platform

Gaming **support** business: customer website + Messenger-style support chat (Google sign-in)
+ agent dashboard + existing Mino CMS. Monorepo, bun workspaces.

## Before doing anything

1. Read `docs/STATUS.md` (current state, next steps, open questions).
2. Read the phase file for the work at hand in `docs/phases/`.
3. Follow the development rules in `docs/PLAN.md` §6. Key ones:
   - Build one phase at a time; review existing code before replacing it.
   - Every DB change = new migration (never edit applied ones).
   - Every endpoint validated + authorized; messages persisted before ack/broadcast.
   - Change `docs/api/*.md` first, then api and web.
   - Tests with every feature (`docs/TESTING.md`); no fake/placeholder features in the UI.
   - No invented business facts, stats, reviews or contact details.
   - No new dependencies or infrastructure without a reason recorded in `docs/DECISIONS.md`.
4. At the end of a session: update `docs/STATUS.md`, `docs/FEATURES.md`, and the phase file.

## Layout

- `apps/web` — TanStack Start (React 19, Tailwind v4, TanStack Query, Zod). Biome: tabs, double quotes.
- `apps/api` — Go 1.26, chi, pgx + sqlc (`make sqlc`), coder/websocket. Module `lqz/api`.
- `compose.yaml` — dev PostgreSQL on 127.0.0.1:5434 (5432 is taken on the dev machine).
- `docs/` — everything else; index in `docs/README.md`.
- Mino CMS is a separate repo at `~/jaldabir/work-repo/mino` — read-only from here.

## Commands

```bash
docker compose up -d db          # dev database
bun run dev:all                  # API + website + agent inbox together (Ctrl+C stops all)
bun run dev:api                  # API :8080 (uses apps/api/.env or .env.example)
bun dev                          # website :3000, proxies /api (+ WebSocket) to :8080
bun run dev:mino                 # Mino CMS http://127.0.0.1:1338/admin (native; site `lqz`)
bun run dev:admin                # agent inbox http://127.0.0.1:3001 (localhost:3001 redirects there;
                                 # the API only accepts ADMIN_URL=http://127.0.0.1:3001 as admin origin)
cd apps/web && bun test && bun run typecheck && bun run check && bun run build
cd apps/api && make test && go vet ./...
```

Customers sign in on the website with Google only (no dev sign-in there). Agents use the admin
inbox; in dev builds it has a collapsed developer sign-in when the API runs with `DEV_LOGIN=true`
(never in production); `agent@example.com` is an agent in `.env.example`.

## Design

Royal night casino, from the owner's logo: plum surfaces, crown gold `#F5C23A` for actions,
queen magenta `#F25CC0` for links/focus, cream text; Bricolage Grotesque headings. Tokens in
`packages/chat-ui/src/theme.css`, rules in `docs/DESIGN_SYSTEM.md`, screens in `docs/design/UI_SPECS.md`.

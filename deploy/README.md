# Test server: everything with one `docker compose up`

For a **test** server (e.g. one AWS EC2 instance). Production is [docs/OPERATIONS.md](../docs/OPERATIONS.md).

Runs PostgreSQL, the API, the website, the agent inbox, Mino (CMS) and Caddy. Caddy is the
only thing with open ports; it sends `/api` (and the WebSocket) on the website and inbox
addresses to the API, so both apps and the phone apps talk to the same API.

| What | Address (port setup) |
|---|---|
| Website | `http://<host>` |
| Agent inbox | `http://<host>:3001` |
| Mino admin | `http://<host>:1337/admin` |
| API (for phone test builds) | `http://<host>/api/...` → `LQZ_API_URL=http://<host>` |

## Run

1. EC2: Ubuntu, 2 GB RAM or more (the builds need it), Docker + Compose plugin installed.
   Security group: allow 80, 3001, 1337 (and 443 for the domain setup) **from your own IP
   only** while testing.
2. Upload the whole repo, then:

   ```bash
   cd deploy
   cp .env.example .env      # set POSTGRES_PASSWORD, the three URLs, agent login
   docker compose up -d --build
   # or, with the full list of settings in .env2 (every variable, passwords generated):
   docker compose --env-file .env2 up -d --build
   docker compose ps         # all "healthy"; logs: docker compose logs -f api
   ```

3. **Open Mino right away**: `http://<host>:1337/admin`. The first visit is a setup page
   (super admin + first site): until it is done anyone who can reach it can claim it. Make the
   site key `lqz`.
4. Content types (from your laptop, in the repo root):
   `MINO_URL=http://<host>:1337 MINO_ADMIN_EMAIL=… MINO_ADMIN_PASSWORD=… bun scripts/cms/setup.ts`
5. In Mino make a read-only API token, put it in `.env` as `MINO_TOKEN`, then
   `docker compose up -d` (recreates web, admin and api with it).

Update after a new upload: `docker compose up -d --build`. Data stays in Docker volumes;
`docker compose down -v` deletes **all** of it.

## Sign-in on a test server

- **Agents**: `AGENT_LOGIN_EMAIL` / `AGENT_LOGIN_PASSWORD` on the inbox (also the team app).
- **Customers**: Google only. Google accepts only https domains (or localhost) as redirect
  addresses, so this needs the domain setup below and a Google OAuth client with
  `https://<website domain>/api/auth/google/callback`.
- One browser can't be a customer and an agent on the same host at once (one cookie name).
  Use two host names (public IP and the EC2 DNS name) or two browsers.

## With domains + https

Point DNS A records at the server, open 80 and 443, and in `.env`:

```
WEB_ADDRESS=lqz.example.com          PUBLIC_URL=https://lqz.example.com
ADMIN_ADDRESS=admin.lqz.example.com  ADMIN_URL=https://admin.lqz.example.com
MINO_ADDRESS=cms.lqz.example.com     MINO_PUBLIC_URL=https://cms.lqz.example.com
```

Caddy gets the certificates itself. On https `DEV_LOGIN` is refused and
`AGENT_LOGIN_PASSWORD` must be 12+ characters.

## Notes

- Mino is built from its GitHub repo by default; set `MINO_BUILD_CONTEXT` to a local folder
  to build an uploaded copy instead.
- Mino gets its own `mino` database on the same PostgreSQL (`initdb/`, first start only).
- Uploads (pictures, payout tags, APKs) are on Docker volumes, not Spaces/S3.
- Push and outreach email stay off unless you set them (see `.env.example`).

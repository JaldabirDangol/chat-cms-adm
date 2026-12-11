# Operations

Deployment and running in production. Implemented in [phase 8](phases/08-production.md);
local development is in the root [README](../README.md).

## Topology

One DigitalOcean VPS (start 2 vCPU / 4 GB) running Dokploy (Traefik for TLS and routing).

| Service | Image | Route | Notes |
|---|---|---|---|
| web | `apps/web` Dockerfile | `https://<domain>/` | SSR on Bun, port 3000 |
| api | `apps/api` Dockerfile | `https://<domain>/api/*` (incl. WebSocket) | Same domain → first-party cookies |
| admin | `apps/admin` Dockerfile | `https://admin.<domain>/` (own origin = `ADMIN_URL`) | SSR on Bun, port 3001 |
| postgres | `postgres:17` | internal only | Persistent volume, never exposed publicly |
| mino | Mino image | `https://cms.<domain>/` | Own database on the same PostgreSQL server |
| worker | api binary, worker mode | internal | Only when phase 6 needs it |

Traefik must allow WebSocket upgrades and long-lived connections on `/api/ws`.

## Images

| Image | Build | Listens | Health |
|---|---|---|---|
| web | `docker build -f apps/web/Dockerfile .` (repo root) | `PORT`, default 3000 | `GET /healthz` |
| admin | `docker build -f apps/admin/Dockerfile .` (repo root) | `PORT`, default 3001 | `GET /healthz` |
| api | `docker build -f apps/api/Dockerfile .` (repo root, or `make docker`) | `ADDR`, default `:8080` | `/healthz`, `/readyz` |

- web/admin: multi-stage. Install only the app's workspace (`bun install --frozen-lockfile
  --filter <app>`), `vite build`, then `bun build` bundles the SSR server with its npm imports,
  so the final `oven/bun:<v>-slim` image has no `node_modules` (≈290 MB, mostly Bun itself).
  A small `serve.ts` (in the Dockerfile) serves `dist/client` (hashed `/assets/*` cached
  immutable), answers `/healthz`, and hands everything else to TanStack Start. Runs as `bun`
  (uid 1000). A new workspace `package.json` must be added to the Dockerfiles' manifest
  `COPY` lines, or the frozen install fails.
- The images run Bun ≥ 1.4: Bun 1.3.9 crashes importing `react-dom/server` with
  `NODE_ENV=production`. Local dev is unaffected (Vite's SSR runs on Node).
- Nothing domain-specific is baked in: no `VITE_*` variables are used; server-side settings
  (`MINO_URL`, `MINO_SITE`, `MINO_TOKEN`) are read from the environment at runtime.
- `.env` files are excluded by `.dockerignore` and never enter an image.
- **Dokploy** (build type *Dockerfile*), one application per image: Build Path `apps/web`,
  `apps/admin` or `apps/api`; Docker File `Dockerfile`; Docker Context Path `.`. Dokploy reads
  the Dockerfile under the build path but resolves the context from the repo root, so all three
  build from the root and use the root `.dockerignore`.
- The website and inbox call the API at same-origin `/api`, so each origin needs Traefik to
  route `/api/*` (incl. `/api/ws` upgrades) to the api service.
- CI (`.github/workflows/ci.yml`) builds all three images on every PR and push to `main`
  (no push to a registry yet).

## Configuration

All config via environment variables (see `apps/api/.env.example`, `docs/api/chat-v1.md`).
Production must have: `PUBLIC_URL=https://…`, `ADMIN_URL=https://…`, `DEV_LOGIN=false`,
Google client id/secret, `AGENT_EMAILS`, `LOG_FORMAT=json`, `TRUST_PROXY=true`. web/admin:
`MINO_URL`, `MINO_SITE`, `MINO_TOKEN` (read-only Mino token; optional for admin and api — the api
reads the forced-update minimums from it). Google OAuth client: authorized redirect URI
`https://<domain>/api/auth/google/callback`.

## Push notifications

Messages reach a closed Android app through Firebase Cloud Messaging (free). Contract:
[api/push-v1.md](api/push-v1.md). Without this setup everything else works, and the apps notify
only while they are running. One Firebase project serves both apps:

1. <https://console.firebase.google.com> → create a project (Analytics isn't needed).
2. Add two Android apps to it: `com.lqz.customer` and `com.lqz.team`. Then download
   `google-services.json` (after adding both, so it lists both) and save the same file as
   `apps/mobile/google-services.json` and `apps/mobile-admin/google-services.json`.
3. Project settings → Service accounts → Generate new private key. **This file is a secret**: keep
   it outside the repo, readable only by you (`chmod 600`), and set
   `FCM_CREDENTIALS_FILE=/absolute/path/key.json` in `apps/api/.env`. In production mount it into
   the API container and point the variable at it.
4. Restart the API; its "listening" log line must say `push=true`. Rebuild and reinstall both apps:
   `bun run android:mobile`, `bun run android:team`.

Check: sign in on a phone, allow notifications, swipe the app away, send a message from the other
side; the notification comes after about 3 seconds. "Force stop" in Android's settings blocks
pushes until the app is opened again. The API log says `push: …` when a delivery fails. Leaked
key: delete it in Google Cloud → IAM → Service accounts → Keys, create a new one, restart.

## Email to quiet players

Agents can email quiet players from the Quiet page ([api/outreach-v1.md](api/outreach-v1.md)).
Until this is set up, email shows as unavailable and chat messages still work.

1. Pick a provider with SMTP (Amazon SES, Postmark, Resend, Brevo…). **Check its rules allow
   your content first**; many restrict gambling-related mail and close accounts that break them.
2. Use an address on a domain you own, e.g. `support@<your domain>`. In the domain's DNS add the
   records the provider gives you: **SPF**, **DKIM**, and a **DMARC** record. Without them most
   mail lands in spam.
3. Set in `apps/api/.env` (production: the API's environment): `SMTP_HOST`, `SMTP_PORT` (587, or
   465), `SMTP_USERNAME`, `SMTP_PASSWORD` (**secret**), `MAIL_FROM`. The sender name is
   `SUPPORT_NAME`. `PUBLIC_URL` must be the real website address: the unsubscribe link uses it.
4. Restart the API; its "listening" log line must say `email=true`.

### With Resend (owner's choice, 2026-12-08)

No code change: Resend accepts SMTP, which the API already uses.

1. resend.com → **Domains** → add your domain (a subdomain such as `mail.<your domain>` keeps
   this mail apart from your other mail). Add the DNS records Resend shows (DKIM, SPF), plus a
   DMARC record (`_dmarc` TXT, start with `v=DMARC1; p=none;`). Wait until the domain shows
   **Verified**.
2. **API Keys** → create a key with **Sending access**, limited to that domain. Copy it once; it
   is the SMTP password. Never put it in git, chat, or the apps.
3. `apps/api/.env` (production: the API's environment):

   ```
   SMTP_HOST=smtp.resend.com
   SMTP_PORT=465
   SMTP_USERNAME=resend
   SMTP_PASSWORD=re_…            # the API key
   MAIL_FROM=support@<verified domain>
   ```

   `MAIL_FROM` must be on the verified domain. 587 (STARTTLS) also works if 465 is blocked.
4. Restart the API; the log line must say `email=true`. Sends and bounces show in Resend's
   **Emails** page. Read Resend's acceptable use policy for gaming / gambling content first.

Check: email one test player (a quiet account of your own), open the email, follow the
unsubscribe link and confirm. The API log says `outreach: email …` when a send fails; failed
emails are retried 5 times over about 3 hours, then marked failed. Leaked SMTP password: revoke
it at the provider, set a new one, restart.

## Vault PIN

The team app's hidden vault ([api/vault-v1.md](api/vault-v1.md)) has one PIN for the whole team.
There is no way back from a forgotten PIN: the reset **deletes every vault note** and the PIN,
and the next agent to open the vault sets a new one. On the database:

```sql
BEGIN; DELETE FROM vault_notes; DELETE FROM vault_pin; COMMIT;
```

Restart the API afterwards (or wait 15 minutes) so any open vault on a phone locks. The notes are
not encrypted: whoever can read the database, or its backups, can read them.

## Website address, search and app downloads

Website server settings (`apps/web/.env`, production: the web container's environment):

- `SITE_URL` — the live address, e.g. `https://<your domain>`. **Set it in production**: canonical
  links, share cards, `robots.txt` and `sitemap.xml` use it (without it they use the request's
  own address, which behind the proxy can be an internal one).
- Agent inbox server (`apps/admin/.env` / its container): `API_URL` — where it can reach the API
  to check that a visitor of its **Download** page is a signed-in agent (default
  `http://localhost:8080`; in production the API container's internal address). It also needs
  the same `MINO_URL`, `MINO_SITE`, `MINO_TOKEN` as for game names.
- **App downloads are uploaded in Mino** → *App downloads* (customer app, team app, optional
  version). Saving publishes; the website shows it within 30 s. Files go wherever Mino keeps
  media: **DigitalOcean Spaces** in production (Mino's S3 settings). The website offers only the
  customer app; the team app is only on the agent inbox's **Download** page (signed-in agents).
  - Phones on the Wi-Fi (dev): run Mino with `MINO_ADDR=0.0.0.0:1338
    MINO_PUBLIC_URL=http://<computer's IP>:1338` and the website with `bun dev --host`, or the
    download links point at 127.0.0.1, which on a phone is the phone itself.
  - Forgot the dev Mino password: `MINO_NEW_PASSWORD='…' bun scripts/cms/reset-password.ts <admin
    email>` (dev database only).
  - Mino accepts uploads up to `MINO_UPLOAD_MAX_MB` (default **25**): set it above the APK size
    (e.g. `150`) on the Mino server, and allow the same body size in any proxy in front of Mino.
  - First time only: run `bun scripts/cms/setup.ts --no-seed` (Mino admin email + password) to
    create the *App downloads* type. Mino must be a version that stores `.apk` files as `.apk`.
- **Forced update:** after publishing a new APK, fill *oldest version allowed* in Mino's App
  downloads only when old versions must stop working (takes effect within ~6 minutes: 1 min API
  cache + 5 min app cache). A value above the uploaded version is ignored (see the API log).
  `MOBILE_MIN_VERSION_*` on the API is only an emergency floor.
- Once live: add the site in Google Search Console and submit `https://<your domain>/sitemap.xml`.

## Android APKs

Built on this computer, signed with each app's own key, uploaded in Mino → *App downloads*.

```bash
LQZ_API_URL=https://<api address> LQZ_SITE_URL=https://<website> scripts/build-apk.sh customer
LQZ_API_URL=https://<api address> LQZ_SITE_URL=https://<website> scripts/build-apk.sh team
```

- Output: `dist/apk/lqz-<app>-<version>.apk` (arm64 phones; `ANDROID_ABI` to change).
- Upload both into Mino → App downloads in one go (also creates the type the first time):
  `MINO_ADMIN_EMAIL=… MINO_ADMIN_PASSWORD=… bun scripts/cms/setup.ts --no-seed --apks`.
  Or upload them by hand in Mino's admin.
- **Signing keys:** `~/.lqz-keys/lqz-customer.jks` and `lqz-team.jks`, passwords in the `.pass`
  files next to them, made on the first build. **Back up that folder somewhere safe, offline.**
  A new version installs over an old one only when signed with the same key; without it, every
  phone has to uninstall (and lose its sign-in) first. Never put the keys in git or Mino.
- Before a new release, raise `expo.version` in the app's `app.json`.
- The server address is fixed in the APK. **Test builds** against this laptop on the local Wi-Fi:
  `LQZ_API_URL=http://<laptop IP>:8080 LQZ_SITE_URL=http://<laptop IP>:3000 LQZ_ALLOW_HTTP=1`.
  For those the website must listen on the network (`bun dev --host`); customers' Google sign-in
  doesn't work there (Google only allows registered addresses), the team password sign-in does.
  Game pictures come from Mino's address (`MINO_PUBLIC_URL`, 127.0.0.1 in dev) and don't load on
  the phone unless that is the laptop's IP too. Never give a test build to customers.
- `scripts/build-apk.sh` regenerates the app's `android/` folder (`expo prebuild --clean`);
  afterwards `bun run android:mobile` / `android:team` set it up for development again.

## Deploys

Full Dokploy walkthrough (services, env, domains, ports, restore): [DEPLOY_DOKPLOY.md](DEPLOY_DOKPLOY.md).

- Build images from `main`; Dokploy redeploys. Migrations run at API startup (advisory lock
  → safe with one instance).
- API shuts down gracefully (closes sockets with 1001, drains HTTP). Clients reconnect and catch
  up, so deploys lose no messages.
- Rollback: redeploy previous image. Migrations must be backward compatible for one release
  (expand → migrate → contract).

## Backups

- Nightly `pg_dump` (custom format) of platform and Mino databases → DigitalOcean Spaces
  (separate bucket), 30 daily + 12 monthly retention.
- Spaces buckets with versioning for attachments/media. **If chat retention is on**
  ([api/settings-v1.md](api/settings-v1.md)), add a lifecycle rule that expires non-current
  versions (e.g. after 30 days); otherwise deleted chat files stay in old versions.
- **Restore drill** monthly and before launch: restore into a scratch DB and run smoke tests.

## Monitoring

- Health: `/healthz` (liveness), `/readyz` (DB). Dokploy/uptime checker alerts on failure.
- Logs: JSON to stdout, collected by Dokploy; keep 14 days.
- Metrics to watch: active sockets, send latency, 5xx rate, DB connections, disk, memory.
- Alerts: API down, error rate spike, disk > 80 %, backup job failed.

## Runbooks

| Situation | Action |
|---|---|
| API down | Check Dokploy logs → `/readyz` → DB container → redeploy previous image |
| DB disk full | Prune old sessions, expand volume, check backup retention |
| Leaked secret | Rotate (Google secret, DB password, Spaces keys, Mino token), redeploy, revoke sessions if session-related |
| Abuse/spam | Suspend user (phase 5), tighten rate limits |
| Data deletion request | Documented SQL procedure (phase 5/8), recorded in audit log |

## Security operations

HTTPS everywhere, HSTS, firewall (only 80/443 + SSH by key), unattended security updates,
non-root containers, PostgreSQL not exposed. See [SECURITY.md](SECURITY.md).

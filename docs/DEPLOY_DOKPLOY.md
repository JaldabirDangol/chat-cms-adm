# Deploying on Dokploy (EC2), from local database to live site

A step-by-step guide that covers the whole move: back up the local databases, create the Dokploy
services, restore the data, set every environment variable, and route the domains.
It follows the deploy that was actually done (2026-12-10) and includes every mistake hit
along the way. For the plain Docker Compose + Caddy setup, see `deploy/` and [OPERATIONS.md](OPERATIONS.md).

> **Never put real secrets in this file.** `<…>` marks a value you copy from Dokploy or generate.
> The database dumps contain personal data. Keep them off git and delete stray copies.

---

## 0. The picture

One Dokploy project, six services:

| Service | Kind | Source | Container port | Public? |
|---|---|---|---|---|
| **site db** | Database → PostgreSQL | image `postgres:18` | 5432 | no (internal only) |
| **mino db** | Database → PostgreSQL | image `postgres:18` | 5432 | no (internal only) |
| **api** | Application | this repo, `apps/api/Dockerfile` | **8080** | via `/api` on the customer + admin domains |
| **cms** (Mino) | Application | repo `JaldabirDangol/mino`, root `Dockerfile` | **1337** | its own domain |
| **customer** (website) | Application | this repo, `apps/web/Dockerfile` | **3000** | its own domain |
| **admin** (agent inbox) | Application | this repo, `apps/admin/Dockerfile` | **3001** | its own domain |

```
Browser ──https──▶ Traefik (Dokploy)
   customer-domain/        → customer :3000
   customer-domain/api/... → api :8080      (chat, WebSocket, uploads, Google login)
   admin-domain/           → admin :3001
   admin-domain/api/...    → api :8080
   cms-domain/             → cms :1337

Inside the Docker network (no domain needed):
   api   → site db :5432 / lqz
   cms   → mino db :5432 / lqz  (schema "mino")
   admin → api :8080            (API_URL, server-side check)
   customer, admin → cms :1337  (MINO_URL, CMS content)
```

The browser always calls `/api/...` on **the same domain the page came from**. The website and
inbox servers do not forward `/api` themselves, so Traefik must route it (step 6). That is why the
customer site needs no `API_URL`.

**Internal hostnames** are the Dokploy *app names* shown on each service page (for example
`lucyqueen-api-tph6da`, `lucyqueen-sitedb-vpxfey`). Below they are written as `<api-app>`,
`<sitedb-app>`, `<minodb-app>` and `<cms-app>`. Never use `localhost` between services, because
inside a container `localhost` means that container itself.

---

## 1. Back up the local databases

In local dev, the platform tables (schema `public`) and Mino (schema `mino`) live in **one**
database, `lqz`. Production keeps them in two databases, so take two dumps and keep each
one to its own schema.

```bash
# Local native PostgreSQL (DATABASE_URL from apps/api/.env), e.g. postgres://lqz:…@localhost:5432/lqz
LOCAL=postgres://lqz:<local-pw>@localhost:5432/lqz

pg_dump -Fc --no-owner --no-privileges --exclude-schema=mino -f ~/site_backup.dump "$LOCAL"
pg_dump -Fc --no-owner --no-privileges --schema=mino          -f ~/mino_backup.dump "$LOCAL"
```

Check them:

```bash
# Count TABLE definitions only. A plain `grep ' TABLE '` also matches the
# `TABLE DATA` lines and counts every table twice.
pg_restore -l ~/site_backup.dump | grep -cE ' TABLE [^D]'
pg_restore -l ~/mino_backup.dump | grep -cE ' TABLE [^D]'
```

(`scripts/db-backup.sh` makes the same kind of dumps for routine backups.)

**Uploaded files are not in the dumps.** Copy these folders separately in step 8:
- Mino media and APKs: `.mino/uploads/` (local dev)
- Chat attachments: the API's `UPLOAD_DIR` (default `apps/api/data/uploads/`)

---

## 2. Create the two database services

Dokploy → project → **Create Service → Database → PostgreSQL**, twice (`sitedb` and `minodb`).

- Image: `postgres:18` (a dump from PostgreSQL 16 restores fine into 18).
- **Database Name: `lqz`**. Set it here and step 3 needs no `CREATE DATABASE`.
- User: `postgres`. Note the generated password.
- **No external port.** Leave the databases private.
- Deploy both.

Each database page shows *Internal Host*, *Internal Port* (5432) and an *Internal Connection URL*.
That URL ends in the database name. If the service was created with database `postgres`, change
the end of the URL to `/lqz` after step 3. Host, user and password stay the same: one
PostgreSQL server can hold several databases, and Dokploy only displays the one it created.

---

## 3. Restore the dumps on EC2

```bash
KEY=~/jaldabir/key/<key>.pem
EC2=ubuntu@<ec2-ip>
```

**3a. Only if the services were created with database `postgres`.** On EC2, create `lqz`:

```bash
SITE=$(sudo docker ps -q -f name=<sitedb-app> | head -1)
MINO=$(sudo docker ps -q -f name=<minodb-app> | head -1)
sudo docker exec $SITE psql -U postgres -c "CREATE DATABASE lqz;"
sudo docker exec $MINO psql -U postgres -c "CREATE DATABASE lqz;"
```

`pg_restore -d lqz` never creates the database. It loads into one that already exists.

**3b. Stream each dump over SSH into its container** (run on the laptop; nothing is left on EC2):

```bash
cat ~/site_backup.dump | ssh -i $KEY $EC2 \
  'sudo docker exec -i $(sudo docker ps -q -f name=<sitedb-app> | head -1) pg_restore -U postgres -d lqz --no-owner --no-privileges --exit-on-error'

cat ~/mino_backup.dump | ssh -i $KEY $EC2 \
  'sudo docker exec -i $(sudo docker ps -q -f name=<minodb-app> | head -1) pg_restore -U postgres -d lqz --no-owner --no-privileges --exit-on-error'
```

`Permission denied (publickey)` means the `-i <key>.pem` is missing or the path is wrong
(`chmod 400` the key).

**3c. Verify** on EC2. Look the container up each time, because Swarm replaces containers and old IDs stop working:

```bash
sudo docker exec $(sudo docker ps -q -f name=<sitedb-app> | head -1) psql -U postgres -d lqz -c \
 "SELECT table_schema, count(*) FROM information_schema.tables WHERE table_type='BASE TABLE' GROUP BY 1;"
sudo docker exec $(sudo docker ps -q -f name=<minodb-app> | head -1) psql -U postgres -d lqz -c \
 "SET search_path=mino; SELECT slug FROM sites;"        # → lqz
```

Expect: site db has `public` with the platform tables (24 at the time of writing); mino db has
`mino` with 16 tables.

---

## 4. Create the four application services

Dokploy → **Create Service → Application** → Provider: GitHub → Build type **Dockerfile**.

| Service | Repository / branch | Build path | Dockerfile | Docker context |
|---|---|---|---|---|
| api | this repo, `master` | `apps/api` | `Dockerfile` | `.` (repo root) |
| customer | this repo, `master` | `apps/web` | `Dockerfile` | `.` |
| admin | this repo, `master` | `apps/admin` | `Dockerfile` | `.` |
| cms | `JaldabirDangol/mino`, `main` | `/` | `Dockerfile` | `.` |

The three apps from this repo **must** use the repo root as context, because they copy
`packages/*` and the root lockfile.

Set the environment (step 5) and mounts (step 7) **before** the first deploy, or it crash-loops.

---

## 5. Environment variables, per service

Paste these into each service's **Environment** tab: `KEY=value`, with **no quotes and no
spaces around `=`**. All the code reads them at runtime, so none are build args.

### api
```env
DATABASE_URL=postgresql://postgres:<sitedb-password>@<sitedb-app>:5432/lqz?sslmode=disable
ADDR=:8080
PUBLIC_URL=https://<customer-domain>
ADMIN_URL=https://<admin-domain>
GOOGLE_CLIENT_ID=<google-client-id>
GOOGLE_CLIENT_SECRET=<google-client-secret>
AGENT_EMAILS=<agent1@gmail.com>,<agent2@gmail.com>
AGENT_LOGIN_EMAIL=<inbox-login-email>
AGENT_LOGIN_PASSWORD=<long random password, 12+ chars>
DEV_LOGIN=false
TRUST_PROXY=true
SESSION_TTL=720h
LOG_FORMAT=json
UPLOAD_DIR=/data/uploads
FCM_CREDENTIALS_FILE=/secrets/fcm.json
```

The API refuses to start, and logs the reason, when:
- `DEV_LOGIN=true` with an https `PUBLIC_URL`/`ADMIN_URL`
- `FCM_CREDENTIALS_FILE` points to a file that is not in the container. A laptop path like
  `/home/…/secrets/…json` never works there. Either mount the file (step 7) or leave the variable
  out, which turns push notifications off.
- `AGENT_LOGIN_PASSWORD` is under 12 characters on https, or only one of the
  `GOOGLE_*` / `AGENT_LOGIN_*` pair is set.

For the forced update set in Mino (App downloads → *oldest version allowed*), also give the api
`MINO_URL=http://<cms-app>:1337`, `MINO_SITE=lqz` and a read-only `MINO_TOKEN`; without them
only `MOBILE_MIN_VERSION_*` applies.

A healthy start logs `listening … google=true password_login=true push=true`.
Optional extras (SMTP, Spaces, mobile versions) are in [ENV.md](ENV.md).

### cms (Mino)
```env
MINO_DATABASE_URL=postgresql://postgres:<minodb-password>@<minodb-app>:5432/lqz?search_path=mino&sslmode=disable
MINO_PUBLIC_URL=https://<cms-domain>
MINO_CORS_ORIGINS=https://<customer-domain>,https://<admin-domain>
MINO_TRUST_PROXY=true
MINO_LOG_FORMAT=json
MINO_UPLOAD_MAX_MB=200
```

- **`search_path=mino` is required.** The restored data is in schema `mino`. Without it, Mino
  reads the empty `public` schema, creates fresh tables there and shows **"Set up Mino / First run"**.
  Do **not** fill that form in. Fix the URL and redeploy.
- `password authentication failed` in the log means a wrong password. Copy it with the copy button on
  the mino db page, or with `sudo docker exec $(sudo docker ps -q -f name=<minodb-app> | head -1) printenv POSTGRES_PASSWORD`.
- `MINO_UPLOAD_MAX_MB=200`: APKs are ~37 MB and the default limit is 25.

### customer (website)
```env
SITE_URL=https://<customer-domain>
MINO_URL=http://<cms-app>:1337
MINO_SITE=lqz
MINO_TOKEN=<read-only Mino API token>
```
No `API_URL`: the browser reaches the API through `/api` on this domain (step 6).

### admin (agent inbox)
```env
API_URL=http://<api-app>:8080
MINO_URL=http://<cms-app>:1337
MINO_SITE=lqz
MINO_TOKEN=<Mino API token>
```

**Mino token:** tokens are stored only as hashes, so an existing one cannot be read back from the
database. Either reuse the value from your local `apps/web/.env` (the token rows came along with
the restore), or create one in Mino admin → site `lqz` → API tokens (read-only).

---

## 6. Domains: host, path and container port

Each row is one **Domains → Add Domain** entry, on the service named in the first column.
HTTPS on, certificate Let's Encrypt, **strip path off** for every row.

| On service | Host | Path | Container port |
|---|---|---|---|
| customer | `<customer-domain>` | `/` | **3000** |
| admin | `<admin-domain>` | `/` | **3001** |
| cms | `<cms-domain>` | `/` | **1337** |
| **api** | `<customer-domain>` | **`/api`** | **8080** |
| **api** | `<admin-domain>` | **`/api`** | **8080** |
| site db, mino db | none | | |

The two `/api` rows go **on the api service** as extra entries. Do not change the
customer or admin service's own domain to `/api`. Traefik prefers the longer rule, so
`Host && PathPrefix(/api)` wins over plain `Host` for `/api/...`, and everything else goes to the
site. The API's routes start with `/api`, so stripping the path breaks them.

The api service can keep its auto-generated domain, but it serves nothing at `/` (a 404 there is
normal). Its health checks are `/healthz` and `/readyz` (root, not under `/api`).

Redeploy a service after changing its domains. To check what Traefik got:

```bash
sudo grep -h -A1 "rule:" /etc/dokploy/traefik/dynamic/<admin-app>.yml /etc/dokploy/traefik/dynamic/<api-app>.yml
```
The admin file should contain only `Host(admin…)`, and the api file should contain `Host(admin…) && PathPrefix(/api)`.

**Google sign-in:** Google Cloud Console → Credentials → OAuth client:
- Authorized JavaScript origin: `https://<customer-domain>`
- Authorized redirect URI: `https://<customer-domain>/api/auth/google/callback`

---

## 7. Mounts (Advanced → Volumes)

All three app images run as the `nonroot` user (uid **65532**).

Use **Bind Mounts** with absolute host paths. A bind mount whose host path is a bare name such as
`lqz-mino-data` makes the deploy roll back with *"invalid bind mount source, must be an absolute path"*.

| Service | Type | Host path | Mount path | Why |
|---|---|---|---|---|
| api | Bind | `/opt/lqz/api-data` | `/data` | chat attachments survive redeploys |
| api | Bind | `/opt/lqz/secrets` | `/secrets` | Firebase key for push |
| cms | Bind | `/opt/lqz/mino-data` | `/data` | Mino media + APKs (`/data/uploads`) |

Create the folders first and give them to uid 65532:

```bash
sudo mkdir -p /opt/lqz/mino-data/uploads /opt/lqz/api-data/uploads /opt/lqz/secrets
sudo chown -R 65532:65532 /opt/lqz/mino-data /opt/lqz/api-data
```

Put the Firebase key on EC2 (run on the laptop, then on EC2):

```bash
scp -i $KEY ~/secrets/<fcm-key>.json $EC2:/home/ubuntu/
# on EC2:
sudo mkdir -p /opt/lqz/secrets
sudo mv ~/<fcm-key>.json /opt/lqz/secrets/fcm.json
sudo chown 65532:65532 /opt/lqz/secrets/fcm.json && sudo chmod 400 /opt/lqz/secrets/fcm.json
```

Never put the key in git or paste it into the Environment tab.

---

## 8. Copy uploaded files (only if local uploads exist)

```bash
# laptop
tar -czf /tmp/mino-uploads.tgz -C .mino/uploads .
tar -czf /tmp/api-uploads.tgz  -C apps/api/data/uploads .
scp -i $KEY /tmp/mino-uploads.tgz /tmp/api-uploads.tgz $EC2:/home/ubuntu/
# EC2: each step runs only if the previous one worked
sudo tar -xzf ~/mino-uploads.tgz -C /opt/lqz/mino-data/uploads \
 && sudo tar -xzf ~/api-uploads.tgz -C /opt/lqz/api-data/uploads \
 && sudo chown -R 65532:65532 /opt/lqz/mino-data /opt/lqz/api-data \
 && sudo du -sh /opt/lqz/mino-data/uploads /opt/lqz/api-data/uploads
```

Delete the `.tgz` files only after the images show on the site. Mino builds image links at request
time as `MINO_PUBLIC_URL + /uploads/<file>`, so `MINO_PUBLIC_URL` must be `https://`. Otherwise the
browser blocks the images on the https pages.

---

## 9. Deploy order and checks

Deploy **site db, mino db → api → cms → customer → admin**.

| Check | Expect |
|---|---|
| `curl -i https://<admin-domain>/api/me` | `401` + small JSON (from the API) |
| `curl -i https://<customer-domain>/api/me` | `401` + JSON |
| `https://<cms-domain>/admin` | Mino **login** page, not "Set up Mino" |
| customer homepage | CMS content shows |
| admin inbox | sign-in screen, not "Can't reach the chat service" |

Logs: `sudo docker service logs --tail 30 <app-name>`. When a deploy says *"Swarm service update
rolled back … non-zero exit (1)"*, the image built but the program exited. The last log line
gives the reason.

### What a wrong answer means

| Symptom | Cause | Fix |
|---|---|---|
| `/api/me` returns the **inbox's** "404 · Not found" HTML page | `/api` is routed to the admin app | Add the `/api` domain **on the api service** |
| Plain-text `404 page not found` on the site's homepage | The site's own domain was changed to path `/api`, so `/` has no route | Set the site domain back to path `/`, then add `/api` on the api service |
| `502 Bad Gateway` | Wrong container port, or the service is down | Check the port column in step 6 and the service logs |
| Admin: "Can't reach the chat service" | The API is down or `/api` is not routed on the admin domain | Check the API log, then `curl …/api/me` |
| Mino: "Set up Mino / First run" | `search_path=mino` missing or wrong DB | Fix `MINO_DATABASE_URL` (step 5) |
| `password authentication failed` | Wrong DB password in the URL | Copy it from the DB service page |
| `FCM_CREDENTIALS_FILE: … no such file` | Laptop path, or missing mount | Step 7, or remove the variable |
| `DEV_LOGIN=true is refused …` | Dev login on https | `DEV_LOGIN=false` |
| Images 404 / broken | Upload files not copied, or `MINO_PUBLIC_URL` is `http://` | Step 8 |
| `invalid bind mount source, must be an absolute path` | Bind mount with a bare name | Step 7: host path `/opt/lqz/...` |
| `docker exec … container … is not running` | Swarm replaced the container | Use `$(sudo docker ps -q -f name=<app> \| head -1)` |
| `exec: "<container id>": executable file not found` | Two containers matched during a redeploy | Add `\| head -1` to the lookup |

---

## 10. Afterwards

- **Security group:** open 22 (your IP only), 80 and 443. Keep 5432 closed. Restrict Dokploy's
  :3000 to your IP or put it behind a domain.
- **Rotate anything that was pasted into chats or screenshots:** DB passwords (Dokploy → DB →
  password edit, then update the URLs), the Google client secret, and the agent login password.
- **Leftovers from a first try without `search_path`:** empty Mino tables in `public` on mino db,
  and (with an old full dump) a copy of schema `mino` on site db. The API never reads `mino`.
  Check that they are empty or unused before running `DROP`, and **never** drop `mino` on mino db.
- Routine backups: [OPERATIONS.md § Backups](OPERATIONS.md#backups).

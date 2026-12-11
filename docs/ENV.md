# All four apps — environment variables and secrets (one list)

**Names, purpose and where each value comes from. No values live in this file**: real values
(passwords, keys, emails) go in each person's own shell, the API's `.env`, or a password
manager — never in git, chat or screenshots. Both phone apps: customer app (`apps/mobile`) and
team app (`apps/mobile-admin`), plus the website (`apps/web`), the agent inbox (`apps/admin`) and the
API they all talk to (`apps/api`). Sections 1–2 are the phone apps, 3 the API, 4 the website and
inbox servers, 5 Mino.

## 1. Building an app (`scripts/build-apk.sh`)

| Name | Secret? | Used by | What / where it comes from |
|---|---|---|---|
| `LQZ_API_URL` | no | build script | API address baked into the app (https in production). Sets `EXPO_PUBLIC_API_URL`. |
| `LQZ_SITE_URL` | no | build script | Website address baked in. Sets `EXPO_PUBLIC_SITE_URL`. |
| `LQZ_ALLOW_HTTP` | no | build script | `1` allows `http://` for a Wi-Fi test build only. Never for customers. |
| `EXPO_PUBLIC_API_URL` | no | both apps (`app.config.js`, `src/config.ts`) | Set by the script from `LQZ_API_URL`; for `expo start` set it yourself. |
| `EXPO_PUBLIC_SITE_URL` | no | both apps | Same, from `LQZ_SITE_URL`. |
| `LQZ_STORE_FILE` | no | Gradle signing (`scripts/expo/withReleaseBuild.js`) | Set by the script: `~/.lqz-keys/lqz-<app>.jks`. |
| `LQZ_KEY_ALIAS` | no | Gradle signing | Set by the script: `lqz-customer` / `lqz-team`. |
| `LQZ_STORE_PASSWORD` | **yes** | Gradle signing | Read by the script from `~/.lqz-keys/lqz-<app>.pass`. Owner keeps the backup. |
| `ANDROID_HOME`, `JAVA_HOME` | no | Android build | Local SDK and JDK paths on the build machine. |

**Signing files (secret, owner backs them up):** `~/.lqz-keys/lqz-customer.jks` + `.pass`,
`~/.lqz-keys/lqz-team.jks` + `.pass`. Losing them means existing installs can't be updated.

## 2. Push notifications (Firebase)

| Item | Secret? | Where it goes | Source |
|---|---|---|---|
| `google-services.json` (per app) | no (config, not a key) | `apps/mobile/` and `apps/mobile-admin/` (picked up by `app.config.js` when present) | Firebase console → project settings → each Android app. **Waiting for the owner's Firebase project.** |
| `FCM_CREDENTIALS_FILE` | **yes** | API `.env`: path to the service-account JSON on the server | Firebase console → service accounts → generate key. Empty = push off. |

## 3. API settings the apps depend on (`apps/api/.env`)

| Name | Secret? | Purpose for the apps |
|---|---|---|
| `PUBLIC_URL` | no | Website address; customer-app Google sign-in returns through it. |
| `ADMIN_URL` | no | Inbox address (admin origin). |
| `GOOGLE_CLIENT_ID` | no | Google sign-in (customer app and website). |
| `GOOGLE_CLIENT_SECRET` | **yes** | Google sign-in. |
| `AGENT_EMAILS` | no (emails) | Comma list of Google accounts that become agents (team app sign-in). |
| `AGENT_LOGIN_EMAIL`, `AGENT_LOGIN_PASSWORD` | **yes** | Shared team login (email + password) used by the team app. Changing the password signs every team phone out. |
| `DEV_LOGIN` | no | `true` only in development (developer sign-in). Never in production. |
| `MOBILE_MIN_VERSION_CUSTOMER`, `MOBILE_MIN_VERSION_TEAM` | no | Emergency floor for the oldest app version allowed. Normally the owner sets it in Mino (App downloads). |
| `MINO_URL`, `MINO_SITE` | no | Where the API reads the app minimum versions and the update download link. |
| `MINO_TOKEN` | **yes** | Read-only Mino token for the API (optional; without it only the env floor applies). |
| `SESSION_TTL` | no | How long a sign-in lasts. |
| `SUPPORT_NAME` | no | Name customers see for the team (also in push titles). |
| `DATABASE_URL` | **yes** | PostgreSQL connection string. |
| `STORAGE`, `UPLOAD_DIR`, `SPACES_BUCKET`, `SPACES_ENDPOINT`, `SPACES_REGION`, `SPACES_PREFIX` | no | Where uploads (pictures, payout-tag images) are kept. |
| `SPACES_KEY`, `SPACES_SECRET` | **yes** | DigitalOcean Spaces access, when `STORAGE` uses Spaces. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `MAIL_FROM` | no | Outreach email (Resend/SMTP). |
| `SMTP_PASSWORD` | **yes** | Outreach email. |
| `ADDR`, `LOG_FORMAT` | no | Listen address, log style. |

## 4. Website (`apps/web`) and agent inbox (`apps/admin`) servers

No `VITE_*` variables: nothing is baked into the browser bundles; both read these at runtime
(`apps/web/.env`, `apps/admin/.env` or the container's environment).

| App | Name | Secret? | Purpose |
|---|---|---|---|
| web | `SITE_URL` | no | The live website address (https). **Set in production**: canonical links, share cards, `robots.txt`, `sitemap.xml`. |
| web | `MINO_URL`, `MINO_SITE` | no | Where the website reads its content (Mino CMS) and the site key (`lqz`). |
| web | `MINO_TOKEN` | **yes** | Read-only Mino token for the website. |
| admin | `API_URL` | no | Where the inbox server reaches the API to check a signed-in agent (default `http://localhost:8080`; production: the API container's internal address). |
| admin | `MINO_URL`, `MINO_SITE` | no | Game-name suggestions and the app-download list come from Mino. |
| admin | `MINO_TOKEN` | **yes** | Mino token for the inbox (optional; without it those two lists stay empty). |

Both browsers talk to the API through their own proxy (`/api`, WebSocket), so neither needs the
API address as a variable except `API_URL` above. The API must list the inbox address as
`ADMIN_URL` and the website as `PUBLIC_URL` (section 3) or it refuses their requests (CSRF/origin).

## 5. Mino itself and the setup scripts

| Name | Secret? | Purpose |
|---|---|---|
| `MINO_URL`, `MINO_SITE` | no | Mino address and site key (`lqz`) for `scripts/cms/setup.ts`. |
| `MINO_ADMIN_EMAIL` | no (email) | Mino admin login used by the setup script. |
| `MINO_ADMIN_PASSWORD`, `MINO_NEW_PASSWORD` | **yes** | Mino admin password (current / new). |
| `MINO_UPLOAD_MAX_MB` | no | Must exceed the APK size (default 25; APKs are ~37 MB). |

## Rules

- Share secrets through the owner's password manager, one at a time; do not paste them in chat
  or commit them. `.env` files are git-ignored; `.env.example` shows names only.
- Rotating: `GOOGLE_CLIENT_SECRET`, `AGENT_LOGIN_PASSWORD`, `SPACES_SECRET`, `SMTP_PASSWORD`
  and the Firebase service-account key can each be replaced without rebuilding the apps. The
  signing key can't (see section 1).

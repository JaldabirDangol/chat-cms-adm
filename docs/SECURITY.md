# Security

Baseline that every phase must meet. Review this file when adding endpoints, storage or auth.

## Assets & threats

| Asset | Threats |
|---|---|
| Customer accounts & sessions | Session theft, CSRF, OAuth code/redirect attacks, account takeover |
| Conversations & attachments | Reading another customer's chat (IDOR), leaked file URLs, XSS via message content |
| Agent/admin access | Privilege escalation, a customer reaching agent endpoints, insider misuse |
| Infrastructure secrets | Leaked env/credentials, exposed DB |
| Availability | Message flooding, connection exhaustion, upload abuse |

## Authentication

- **Customers: Google only** (OIDC authorization code + PKCE S256, `state`, `nonce`). ID token
  claims validated: `iss`, `aud`, `exp`, `nonce`, `email_verified`. Users keyed by Google `sub`
  (not email).
- `redirect` after login: relative paths only (`/…`, never `//…` or absolute URLs).
- **Agents:** Google + allowlist (`AGENT_EMAILS`, later `team_members`). Role re-evaluated each login.
- **Dev login** only with `DEV_LOGIN=true`; the API refuses to start with it when `PUBLIC_URL` is https.
- No passwords are stored anywhere in the platform.

## Sessions

- 256-bit random token in cookie `lqz_session`: `HttpOnly`, `SameSite=Lax`, `Secure` on https,
  `Path=/`. Only SHA-256 stored.
- Absolute expiry (`SESSION_TTL`), revoked on logout, suspension, or admin revocation; revocation
  also closes live WebSockets.

## Request protection

- **CSRF:** all non-GET requests and WebSocket upgrades require same-origin `Origin`
  (or `Sec-Fetch-Site: same-origin`).
- **Authorization on every endpoint**: customers only reach their own conversation (derived
  from the session, never from a client-supplied id); agent endpoints require role agent.
  Tests assert both directions.
- **Validation:** strict JSON (unknown fields rejected), body size limits, length limits,
  UUID formats.
- **Rate limits:** sends 20/10 s per user; login start / dev login 10/min per IP; uploads (phase 4).
- **Headers:** `Content-Security-Policy` (self + Google sign-in), `X-Content-Type-Options`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, HSTS in production.
- **XSS:** message bodies are plain text, rendered as text (never `dangerouslySetInnerHTML`).
  Links (if auto-linked later) get `rel="noopener noreferrer nofollow"`.
- **SQL:** sqlc parameterised queries only.

## Attachments (phase 4)

Contract: [api/attachments-v1.md](api/attachments-v1.md). Implemented 2026-12-05.

- Storage is private (local disk 0700, or a private Spaces bucket with `x-amz-acl: private`).
  Files are only served by `GET /api/attachments/{id}` after an authorization check per request
  (uploader before sending; agents and the conversation's customer after). Everyone else → 404.
- Content type sniffed from bytes, allowlist (JPEG/PNG/GIF/WebP, PDF, plain text, ZIP);
  SVG/HTML/XML rejected, including SVG that sniffs as text.
- 10 MiB per file, 10 per message, 30 uploads / min per user.
- JPEG EXIF removed except orientation; PNG text/eXIf and WebP EXIF/XMP chunks removed.
- Downloads: `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`; non-images as
  `Content-Disposition: attachment`.
- Storage keys are the attachment UUID; filenames are display-only (path stripped, control
  characters removed). Unsent uploads are deleted after 24 h.

## Secrets

- Only in environment variables / Dokploy secrets. `.env` files are git-ignored; `.env.example`
  contains no real values.
- The Firebase service-account key (`FCM_CREDENTIALS_FILE`) is a file outside the repo. Anyone with
  it can send notifications to every phone. Pushes carry a name and a 120-character preview through
  Google; they stop when the session ends.
- The Mino API token lives only on the web server, never in the browser bundle.
- Rotate on suspicion; document rotation in [OPERATIONS.md](OPERATIONS.md).

## Admin protection (phase 5)

- Roles owner / admin / agent with least privilege. Sensitive actions (suspend, revoke, export,
  role change) need confirmation and are written to `audit_logs` (append-only).
- Customer passwords: none exist; agents never see Google tokens.

## Logging & privacy

- Logs contain request id, user id, route, status, latency. **Never** message bodies, tokens,
  cookies or OAuth codes.
- Personal data: name, email, avatar, messages. Deletion/export procedure before launch.
- Website visits ([api/visitors-v1.md](api/visitors-v1.md)): a random browser id, page path, and
  derived country, device, browser, system and referring host, for 13 months. Not stored with a
  visit: IP address, full User-Agent, query strings, the customer's account. The public
  `POST /api/visits` is limited to 120 / min per IP.

## Security testing (phase 8, and continuously)

- Automated tests for authz boundaries, CSRF, redirect validation, rate limits (see TESTING.md).
- `govulncheck`, `bun audit` / dependency review in CI.
- Pre-launch checklist: OWASP ASVS L1 walkthrough, header scan, TLS check, manual IDOR
  attempts, WebSocket auth checks, upload abuse tests.

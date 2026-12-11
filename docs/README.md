# Documentation

| Start here | |
|---|---|
| [STATUS.md](STATUS.md) | Where we are, what's next, what we're waiting on |
| [PLAN.md](PLAN.md) | Stack, phases, repo structure, development rules |
| [FEATURES.md](FEATURES.md) | Every requested feature → phase → status |
| [DECISIONS.md](DECISIONS.md) | Why things are the way they are |

| Architecture | |
|---|---|
| [architecture/OVERVIEW.md](architecture/OVERVIEW.md) | System, modules, flows, environments, scaling path |
| [architecture/REALTIME.md](architecture/REALTIME.md) | Instant, lossless, duplicate-free messaging |
| [architecture/DATA_MODEL.md](architecture/DATA_MODEL.md) | Database now and per phase |
| [api/chat-v1.md](api/chat-v1.md) | Chat API contract (source of truth for web ↔ api) |
| [api/push-v1.md](api/push-v1.md) | Push notifications to the Android apps |
| [api/profile-v1.md](api/profile-v1.md) | Profile picture: upload, remove, serve |
| [api/cms-v1.md](api/cms-v1.md) | What the website reads from Mino (content types, token, fallback) |
| [api/settings-v1.md](api/settings-v1.md) | Team settings: chat history retention (auto-delete), live wins switch |
| [api/live-wins-v1.md](api/live-wins-v1.md) | Live wins banner: agents post who won what, website shows it |
| [api/visitors-v1.md](api/visitors-v1.md) | Website visitors (country, device, source) and website/app use in chat |
| [api/outreach-v1.md](api/outreach-v1.md) | Messaging quiet players by chat or email; saved messages; unsubscribe |
| [ENV.md](ENV.md) | Every environment variable and secret of the website, inbox, both phone apps and the API (names only) |
| [api/cashout-v1.md](api/cashout-v1.md) | Players' payout tag (name + image) and the team's Cashout list |
| [api/vault-v1.md](api/vault-v1.md) | The team app's hidden notes behind a team PIN |
| [api/export-v1.md](api/export-v1.md) | Export page: dashboard, visitors and customers as CSV |

| Standards | |
|---|---|
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | Visual direction, tokens, type, motion |
| [design/UI_SPECS.md](design/UI_SPECS.md) | Website, chat and agent dashboard screens |
| [SECURITY.md](SECURITY.md) | Threats, auth, sessions, CSRF, attachments, secrets |
| [TESTING.md](TESTING.md) | Commands, levels, reliability & security tests, per-phase requirements |
| [OPERATIONS.md](OPERATIONS.md) | Deployment, backups, monitoring, runbooks |
| [DEPLOY_DOKPLOY.md](DEPLOY_DOKPLOY.md) | Step by step: local DB → Dokploy on EC2, every service's env, domains, ports, mounts |

| Phases | |
|---|---|
| [00](phases/00-mino-audit.md) Mino audit · [01](phases/01-web.md) Website · [02](phases/02-chat-foundation.md) Chat foundation · [03](phases/03-agent-inbox.md) Agent inbox · [04](phases/04-rich-messaging.md) Rich messaging · [05](phases/05-admin-management.md) Admin management · [06](phases/06-notifications.md) Notifications · [07](phases/07-cms-integration.md) CMS · [08](phases/08-production.md) Production · [09](phases/09-mobile.md) Mobile | |
| [MINO_AUDIT.md](MINO_AUDIT.md) | Existing CMS analysis |

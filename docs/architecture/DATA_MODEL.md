# Data model

Platform database (`apps/api`). Separate from Mino's database.
Every change is a numbered migration in `apps/api/internal/db/migrations`; applied migrations
are never edited.

## Conventions

- Primary keys: `uuid` (generated in the database).
- Timestamps: `timestamptz`, UTC; `created_at` defaults to `clock_timestamp()` where ordering matters.
- Emails stored lowercased with a unique index.
- Soft state via status columns; hard deletes only where privacy requires it.
- Foreign keys always indexed.

## Phase 2 (current)

```
users ─┬─< sessions
       ├── conversations (1 per customer) ─< messages >── users (sender)
```

| Table | Columns (key) | Constraints / indexes |
|---|---|---|
| `users` | id, google_sub, email, name, avatar_url, role (`customer`/`agent`), created_at, updated_at | unique google_sub, unique email |
| `sessions` | id, user_id, token_hash, created_at, last_seen_at, expires_at, revoked_at | unique token_hash; index user_id |
| `conversations` | id, customer_id, status (`open`/`closed`), last_message_at, created_at | unique customer_id |
| `messages` | id, conversation_id, sender_id, client_id, body, created_at | unique (sender_id, client_id); index (conversation_id, created_at desc, id desc); body length 1..4000 |

Added 2026-12-07 (migration 0018, [../api/visitors-v1.md](../api/visitors-v1.md)):

| Table / change | Columns (key) | Constraints / indexes |
|---|---|---|
| `messages.sent_from` | `web` / `app`; null for agents and older messages | check |
| `page_views` | id (bigint identity), visitor_id (random browser id, not a user), created_at, path, referrer (host), country, device, browser, os | index created_at; index (visitor_id, created_at) |

## Planned additions

| Phase | Table / change | Purpose |
|---|---|---|
| 3 | `conversations.assigned_agent_id`, `closed_at`, `closed_by` | Assignment, open/closed |
| 3 | index (status, last_message_at desc), (assigned_agent_id, last_message_at desc) | Inbox views |
| 4 | `message_receipts(user_id, conversation_id, last_delivered_message_id, last_read_message_id, updated_at)` | Receipts, unread counts |
| 4 | `messages.type` (`text`/`image`/`file`/`system`), body nullable for attachment-only | Message types |
| 4 | `attachments(id, uploader_id, conversation_id, message_id null, storage_key, filename, content_type, size_bytes, width, height, sha256, status, created_at)` | Private files in Spaces |
| 5 | `team_members(user_id, role owner/admin/agent, active, invited_by)` replaces `AGENT_EMAILS` | Team & permissions |
| 5 | `users.status` (`active`/`suspended`), `suspended_at`, `suspended_reason` | Suspension |
| 5 | `customer_notes(id, customer_id, author_id, body, created_at)` | Internal notes |
| 5 | `labels`, `conversation_labels` | Tags |
| 5 | `saved_replies(id, title, body, created_by)` | Canned responses |
| 5 | `audit_logs(id, actor_id, action, target_type, target_id, metadata jsonb, ip, created_at)` | Append-only admin activity |
| 6 | `push_subscriptions(id, user_id, endpoint, p256dh, auth, user_agent, created_at, last_used_at)` | Web push |
| 6 | `notification_preferences(user_id, push, email, quiet_hours)` | Preferences |
| 6 | `notifications(id, user_id, kind, payload jsonb, sent_at, read_at)` + outbox/job table | Records + delivery worker |

Mapping to the original entity list: `users` ✓, `agents` → `users.role` + `team_members`,
`roles` → role columns (no generic RBAC table until needed), `sessions` ✓, `conversations` ✓,
`conversation_members` → not needed (1 customer + agents via assignment; revisit for group
chats), `messages` ✓, `attachments`, `message_receipts`, `notifications`, `audit_logs` as above.

## Retention & privacy

- Messages kept indefinitely by default; retention policy decided before launch (phase 8).
- Account deletion request → delete user's messages bodies/attachments or anonymise sender;
  documented procedure in [../OPERATIONS.md](../OPERATIONS.md).
- Expired/revoked sessions pruned periodically.
- Page views deleted after 13 months.

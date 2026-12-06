# Settings API v1 — chat history retention

Team-wide settings, changed from the agent inbox (**Settings** page). Same conventions as
[chat-v1.md](chat-v1.md) (errors, CSRF). Change this file first, then api and admin.

## Decisions (owner's request 2026-12-06)

- **One limit for everyone**: "delete chat history older than N months" applies to every
  conversation alike; there is no per-customer limit. Choices: off (default), 3, 6, 12, 24 months.
- **What is deleted**: every message older than the limit, with its images and files (rows,
  then the stored files). Kept: conversations, customer accounts, agent notes, scam alerts,
  the gallery. Deletion is permanent (database backups keep it until they expire, see
  [../OPERATIONS.md](../OPERATIONS.md); with Spaces versioning, old file versions stay until a
  lifecycle rule expires them).
- Effects: dashboard stats for deleted periods go down; a conversation whose messages are all
  deleted leaves the inbox list until the customer writes again; unread counts are unchanged
  (only messages older than every kept one are removed, so read markers keep their meaning).
- **Who**: any agent (there are no admin roles yet, phase 5). The inbox asks the agent to type
  the period before turning deletion on or shortening it. Who changed it last and when is
  stored and shown; each change is logged by the API.
- **When**: the API checks every hour and deletes in batches of 500 messages; the first run
  happens shortly after start. Open chats see deleted messages disappear on their next load.

## Types

```ts
type Settings = {
  chatRetentionMonths: 3 | 6 | 12 | 24 | null;   // null = keep forever
  liveWinsBanner: boolean;                        // live-wins-v1.md, default false
  updatedAt: string | null;
  updatedBy: { id: string; name: string } | null;
};
```

## Endpoints (agents only, 403 otherwise)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/agent/settings` | `{ settings: Settings }` |
| POST | `/api/agent/settings/live-wins-banner` | `{ enabled: boolean }` → `{ settings }`. See [live-wins-v1.md](live-wins-v1.md). |
| POST | `/api/agent/settings/chat-retention` | `{ months: 3 \| 6 \| 12 \| 24 \| null }` → `{ settings }`. Other values → 422. |

## Database — migration 0012

```
app_settings (id boolean primary key default true check (id),   -- exactly one row
              chat_retention_months int null check (in 3, 6, 12, 24),
              updated_at timestamptz null, updated_by uuid null → users ON DELETE SET NULL)
```

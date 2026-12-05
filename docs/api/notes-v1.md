# Chat API v1 — nicknames and notes

Extends [agent-v1.md](agent-v1.md). Change this file first, then api, web and admin.
Owner's request (2026-12-05).

## Decisions

- One record per customer, three fields:
  - **nickname** — set by agents, **agents only**. Shown in the inbox instead of the customer's
    name (the real name stays visible beside it). Never sent to the customer.
  - **team note** (`agentNote`) — written by agents, **agents only**. Never sent to the customer.
  - **customer note** (`customerNote`) — written by the customer on the website (e.g. game ID,
    server, best time to reach them); **visible to agents** (read-only for them).
- Plain text, rendered as text. Nickname 0..60 characters, notes 0..2000 (after trim; empty
  clears). Last write wins (one shared team note, like the shared inbox).
- Every change is announced to agents (`customer.updated`); a nickname change also sends
  `conversation.updated` so lists and headers update.

## Types

```ts
type CustomerNotes = {
  nickname: string | null;
  agentNote: string | null;
  agentNoteUpdatedAt: string | null;
  agentNoteUpdatedBy: AgentRef | null;
  customerNote: string | null;
  customerNoteUpdatedAt: string | null;
};

// Agents only (absent → null for customers is never sent: the customer view has no nickname)
type Conversation = { …; customer: { id; name; email; avatarUrl; nickname: string | null } };

type CustomerProfile = { …agent-v1…; notes: CustomerNotes };
```

The customer's own `Conversation` always has `customer.nickname: null`.

## Endpoints

| Method | Path | Notes |
|---|---|---|
| POST | `/api/agent/customers/{id}/notes` | Agents. Body: any of `{ "nickname": string \| null, "agentNote": string \| null }` (a missing key is unchanged; `null` or blank clears). Returns `{ notes: CustomerNotes }`. Unknown / non-customer id → 404; too long → 422. |
| GET | `/api/chat/note` | Customers. `{ "note": string \| null, "updatedAt": string \| null }` — only their own note. |
| POST | `/api/chat/note` | Customers. Body `{ "note": string \| null }`. Returns the same shape as GET. |

`q` in `GET /api/agent/conversations` also matches the nickname.

## WebSocket (to agents only)

```ts
{ "type": "customer.updated", "customerId": string }   // refetch the profile / notes
```

## Database — migration 0006

```
customer_notes(customer_id uuid pk fk→users on delete cascade,
               nickname text null check ≤ 60, agent_note text null check ≤ 2000,
               agent_note_updated_at timestamptz null, agent_note_updated_by uuid null fk→users,
               customer_note text null check ≤ 2000, customer_note_updated_at timestamptz null)
```

## Scam alert (2026-12-05)

Agents can mark a customer as a known scammer, with an optional reason. **Agents only**:
never sent to the customer (their own `Conversation` has `customer.scamAlert: false`).

```ts
type ScamAlert = { reason: string | null; flaggedAt: string; flaggedBy: AgentRef | null };
type CustomerNotes = { …; scamAlert: ScamAlert | null };
type Conversation = { …; customer: { …; scamAlert: boolean } };   // agents: red name
```

| Method | Path | Notes |
|---|---|---|
| POST | `/api/agent/customers/{id}/scam` | Agents. Body `{ "flagged": boolean, "reason"?: string \| null }` (reason 0..500 chars, kept only while flagged). Returns `{ notes: CustomerNotes }`. Sends `customer.updated` and `conversation.updated`. |

`GET /api/agent/conversations?q=` is unchanged. Migration **0007** adds
`scam_flagged_at timestamptz null, scam_flagged_by uuid null fk→users, scam_reason text null check ≤ 500`
to `customer_notes`.

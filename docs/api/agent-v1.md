# Chat API v1 — inbox, receipts, typing, presence (phase 3)

Extends [chat-v1.md](chat-v1.md). Everything there still applies (errors, CSRF, idempotency,
`before`/`after`, outbox, catch-up). Change this file first, then api, web and admin.

## Decisions

- **Agent dashboard** is a separate app, `apps/admin`, served in dev at
  **`http://127.0.0.1:3001`** (a different host from the website's `localhost:3000`, so the
  browser keeps separate session cookies and a customer and an agent can be signed in side by
  side). It proxies `/api` (+ WebSocket) to the API like the website. Production:
  `https://admin.<domain>`.
- **Shared team inbox** (Business Suite model): read state on the agent side is per
  conversation for the whole team, not per agent.
- **Unread / Seen:** each conversation stores the last message read by the customer and the
  last message read by the team. Markers only move forward.
- **Auto-assign:** an agent replying to an unassigned conversation becomes its assignee.
- **Auto-reopen:** a customer message in a closed conversation reopens it (unassigned stays
  unassigned; assignee kept).
- **Typing and presence are ephemeral** — never stored, never replayed.
- Dashboard numbers: see [stats-v1.md](stats-v1.md).
- Attachments and image upload: see [attachments-v1.md](attachments-v1.md). Emoji: client-side picker, emoji are
  plain text in `body`.

## Configuration (new)

| Var | Default | |
|---|---|---|
| `ADMIN_URL` | `http://127.0.0.1:3001` | Origin of the agent dashboard. Allowed origins for CSRF/WebSocket = `PUBLIC_URL` + `ADMIN_URL`. `Secure` cookie flag if either is https. Refuse `DEV_LOGIN` if either is https. |
| `AGENT_LOGIN_EMAIL` | — | The agent inbox's sign-in email. Set both or neither; when set it is always an agent (added to `AGENT_EMAILS`). |
| `AGENT_LOGIN_PASSWORD` | — | Its password (plain value in the environment, compared in constant time). At least 12 characters when `PUBLIC_URL` or `ADMIN_URL` is https. |

**Agent sign-in (for now):** the agent inbox shows only an email + password form
(`POST /api/auth/password`, see chat-v1.md). It does not offer Google. Customers on the website
still use Google only.

Google sign-in: `GET /api/auth/google/start?app=admin&redirect=/` uses
`${ADMIN_URL}/api/auth/google/callback` as redirect URI and redirects back into the admin app;
default `app=web` keeps the current behaviour. The chosen app is stored in the state cookie. On
failure redirect to `/?auth_error=1` for admin, `/chat?auth_error=1` for web. Both redirect URIs
must be registered on the Google client.

## Types (changes)

```ts
type AgentRef = { id: string; name: string; avatarUrl: string | null };

type Conversation = {
  id: string;
  customer: { id: string; name: string; email: string; avatarUrl: string | null };
  status: "open" | "closed";
  assignedAgent: AgentRef | null;
  lastMessage: Message | null;            // for list previews
  lastMessageAt: string | null;
  customerLastReadMessageId: string | null;   // drives "Seen" on agent messages
  agentLastReadMessageId: string | null;      // drives "Seen" on customer messages
  unreadCount: number;    // for the VIEWER: customer → agent messages after customerLastRead;
                          //                 agent    → customer messages after agentLastRead
  closedAt: string | null;
  createdAt: string;
};

type CustomerProfile = {
  id: string; name: string; email: string; avatarUrl: string | null;
  createdAt: string;                // account created
  conversationId: string | null;
  messageCount: number;
  firstMessageAt: string | null;
};

type AgentSummary = AgentRef & { email: string; online: boolean };

type QuietCustomer = {
  id: string; name: string; email: string; avatarUrl: string | null;
  conversationId: string;
  lastMessageAt: string;            // the customer's own last message
  lastReached: { chat: string | null; email: string | null };  // outreach-v1.md
  emailUnsubscribed: boolean;                                  // outreach-v1.md
};
```

All existing endpoints returning `Conversation` return the new shape.

## Customer endpoints (new)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/chat/conversation/read` | Body `{ "messageId": uuid }` — must belong to the conversation (else 422). Moves `customerLastReadMessageId` forward only (older id → 204, no change). 204. Broadcasts `conversation.updated` if it moved. |
| GET | `/api/chat/status` | `{ "agentsOnline": boolean }` — true if at least one agent has a live socket. Works signed out too (public, no data beyond the boolean). |

## Agent endpoints (new / changed)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/agent/conversations?view=all\|unassigned\|mine\|unread&q=&limit=30&cursor=` | Every view covers open **and** closed conversations (the inbox no longer closes conversations, owner's request 2026-12-05). `unread` = the team has unread customer messages (`unreadCount > 0`). `closed` is no longer a view (422). `q` matches customer name/email (case-insensitive, contains). Order: `last_message_at desc nulls last, id desc`. Returns `{ conversations, nextCursor: string \| null }`; `cursor` is opaque. Conversations without any message are excluded. |
| GET | `/api/agent/conversations/{id}` | `{ conversation }` |
| GET | `/api/agent/conversations/counts` | `{ "all": n, "unassigned": n, "mine": n, "unread": n }` — same membership as the views (conversations with at least one message). |
| POST | `/api/agent/conversations/{id}/assign` | Body `{ "agentId": uuid \| null }`. Target must be an agent (422 otherwise). Returns `{ conversation }`. |
| POST | `/api/agent/conversations/{id}/close` | Returns `{ conversation }`. Idempotent. **Not used by the inbox UI** since 2026-12-05 (kept for API compatibility; a customer message still reopens). |
| POST | `/api/agent/conversations/{id}/reopen` | Returns `{ conversation }`. Idempotent. Not used by the inbox UI. |
| POST | `/api/agent/conversations/{id}/read` | Body `{ "messageId" }`, same rules as the customer version, moves `agentLastReadMessageId`. 204. |
| GET | `/api/agent/customers?q=&limit=20` | Customer picker (gallery audience). `{ customers: { id, name, email, avatarUrl }[] }`: customers whose name or email contains `q` (case-insensitive), by name; empty `q` → most recently created first. `q` ≤ 100 characters, `limit` 1–50 (else 422). |
| GET | `/api/agent/customers/{id}` | `{ customer: CustomerProfile }`; 404 if not a customer. |
| GET | `/api/agent/customers/quiet?days=7\|15\|30\|60\|90&limit=30&cursor=` | **Quiet players** (owner's request 2026-12-06; 15 replaced 14 on 2026-12-07 to match the outreach rule, 14 is still accepted for older apps): customers whose **own** last message is older than `days` days (agent messages don't count; customers who never wrote are not listed). Order: `lastMessageAt desc, id desc` (most recently gone quiet first). Returns `{ customers: QuietCustomer[], total: n, nextCursor: string \| null }`; `total` counts every match, not the page. `days` required, one of 7, 14, 15, 30, 60, 90; `limit` 1–100 (else 422). Messages deleted by chat retention ([settings-v1.md](settings-v1.md)) no longer count, so with a 3-month limit the 90-day list misses players whose every message has been deleted. |
| GET | `/api/agent/customers/online` | `{ "customerIds": string[] }` — customers with a live socket right now (same debounce as the events below). Agents refetch it on every (re)connect. |
| GET | `/api/agent/agents` | `{ agents: AgentSummary[] }` — users with role agent (have signed in at least once), with live online status. |

Sending (`POST /api/agent/conversations/{id}/messages`) additionally: auto-assigns if unassigned;
the agent's own message also moves `agentLastReadMessageId` to it (you have read what you sent).
Customer send moves `customerLastReadMessageId` likewise and auto-reopens a closed conversation.

## WebSocket (additions)

Server → client:

```ts
{ "type": "conversation.updated", "conversation": Conversation }
// After: new message, assign, close, reopen, read-marker move.
// unreadCount is computed for the recipient's side (all agents share one view; the customer gets theirs).

{ "type": "typing", "conversationId": string, "user": { "id", "name", "role" }, "isTyping": boolean }
// Customer's typing → all agents. Agent's typing → that customer + other agents. Never echoed to the sender.

{ "type": "conversation.deleted", "conversationId": string }
// To agents, when a customer deleted their account (profile-v1.md): drop it from the inbox.

{ "type": "presence", "agentsOnline": boolean }          // to customers, when it flips (debounced 5 s on going offline)
{ "type": "agent.presence", "agentId": string, "online": boolean }   // to agents
{ "type": "customer.presence", "customerId": string, "online": boolean }  // to agents: a customer's
// first socket opened / last socket closed (offline debounced 5 s so a page reload doesn't flicker).
// The inbox shows a green dot on online customers ("player online", added 2026-12-05).
```

Client → server:

```ts
{ "type": "typing", "conversationId"?: string, "isTyping": boolean }
// conversationId required for agents, ignored for customers (their own conversation).
// Server checks access, rate-limits (max 2/s per connection; excess dropped silently), fans out.
```

Client rules: send `isTyping:true` at most every 3 s while the composer has text and keystrokes
continue; send `false` on send, clear, blur, or 4 s idle. Receivers hide the indicator after 6 s
without a refresh. On every (re)connect: refetch conversation(s) and `GET /api/chat/status`
(ephemeral state is not replayed).

## Database — migration 0002

```
conversations
  + assigned_agent_id uuid null references users(id)
  + closed_at timestamptz null, closed_by uuid null references users(id)
  + customer_last_read_message_id uuid null references messages(id) on delete set null
  + agent_last_read_message_id    uuid null references messages(id) on delete set null
  index (status, last_message_at desc, id desc)
  index (assigned_agent_id, status, last_message_at desc)
```

Read-marker "forward only" compares `(created_at, id)` of the stored vs new message.
`unreadCount` is computed in SQL (count of the other side's messages strictly after the
viewer's marker; all of them if the marker is null).

## Admin UI (apps/admin) — Business Suite layout

Desktop (≥ 1280): icon rail · conversation list (tabs All / Unread / Unassigned / Mine with
counts, search) · thread (header: customer, assignee picker; messages with attachments; typing;
Seen; composer with emoji and attach) · customer panel (profile, status, assignee, conversation facts).
Tablet: rail + list + thread, customer panel as drawer. Mobile: list → thread → details drawer.
Spec: [../design/UI_SPECS.md](../design/UI_SPECS.md#agent-dashboard-appsadmin--phase-3).

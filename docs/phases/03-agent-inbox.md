# Phase 3 — Agent inbox (`apps/admin`)

Status: 🟡 built and verified end to end locally (2026-12-05) — see “What’s built”. Depends on phase 2.

## Goal

Support agents work from a Business-Suite-style inbox and can answer customers with minimal
interaction. UI spec: [../design/UI_SPECS.md](../design/UI_SPECS.md#agent-dashboard-appsadmin--phase-3).

## Scope

- New TanStack Start app `apps/admin`; shared code extracted to `packages/api-client` (schemas,
  fetch, realtime, outbox) and `packages/ui` (bubbles, composer, avatar…) — only what both use.
- Agent sign-in (Google + allowlist), non-agents rejected.
- Sidebar: Inbox, Unassigned, Assigned to me (+ placeholders hidden until their phase).
- Conversation list: preview, time, unread dot (client-side until phase 4), assignee; search.
- Thread + composer reusing the reliability layer (outbox, catch-up).
- Customer panel: name, email, avatar, first seen.
- Assignment (assign to me / to agent / unassign), open/closed status.
- In-tab notifications for agents (new conversation / message), sound optional.
- Keyboard shortcuts (j/k, Enter, a, e, Esc).

## API / DB

- Migration: `conversations.assigned_agent_id`, `closed_at`, `closed_by`; inbox indexes.
- Endpoints: `GET /api/agent/conversations?view=all|unassigned|mine&q=`,
  `POST /api/agent/conversations/{id}/assign`, `POST …/close`, `POST …/reopen`.
- Events: `conversation.updated` (assignment/status), `conversation.created`.
- Contract file: `docs/api/agent-v1.md` (write first).

## Tests

Inbox query filters, assignment authorization, events on assignment, Playwright E2E with a
customer and an agent browser, mobile layout screenshots.

## Done when

Two agents can split incoming conversations, reply in real time, close them; everything works
on desktop and phone; tests pass; docs updated.

## What’s built (frontend, 2026-12-05)

Contract: [../api/agent-v1.md](../api/agent-v1.md). Backend built in parallel in `apps/api`.

### Shared packages (TypeScript source, no build step)

- `packages/chat-core` (`@lqz/chat-core/*`): API client + Zod schemas (agent-v1 `Conversation`,
  `CustomerProfile`, `AgentSummary`, pages, counts, status, all socket events), customer +
  agent endpoints (`MessageApi` per conversation), `useRealtime` (all events + `send` for
  typing frames), outbox (now with optional `conversationId`: one agent outbox spans every
  conversation, sends stay ordered), `useOutbox`, `useThread` (first page, older pages,
  `after=` catch-up), receipts (`seenMessageId`, forward-only `nextReadMarker`), `useMarkRead`,
  typing (`TypingSender` throttle 3 s / idle 4 s, receiver expiry 6 s), inbox list logic
  (server order, view/search membership, cursor-safe re-sort `upsertConversation`,
  `withMessage`), timeline (side predicate), unread/title, urls (`googleStartHref(…, "admin")`),
  notifications (base title / external count).
- `packages/chat-ui` (`@lqz/chat-ui/*`): Avatar (+ presence dot), SupportAvatar, MessageList
  (either side as “ours”, group labels, Seen marker, typing bubble, at-bottom reporting),
  Composer (emoji picker, typing callbacks, imperative focus), EmojiPicker (5 curated
  categories + recent, tabs + roving arrow keys, inserts at the caret, no library),
  TypingIndicator, DevSignIn, icons, popover hook, and `theme.css` (design tokens, base layer,
  animations) imported by both apps. Each app `@source`s the package so classes are generated.

### Website (`apps/web`)

Agent typing indicator; “Seen” under the customer’s latest message the team has read; agent
names on replies; header shows “Support online” / “Support away — we’ll reply here” from
`/api/chat/status` + `presence` while connected, connection state otherwise (tooltip);
mark-as-read (tab visible + scrolled to bottom, 400 ms debounce, forward only); emoji picker;
floating chat launcher on every page except `/chat` with an unread badge for signed-in
customers (fetched on mount/focus only).

### Agent dashboard (`apps/admin`, “LQZ Inbox”)

- Dev: `bun run dev:admin` → `http://127.0.0.1:3001` (proxies `/api` + WebSocket to :8080,
  browser Origin forwarded unchanged). Build: `bun run build:admin`.
- Sign-in (changed 2026-12-05, owner's request): email + password only (`POST /api/auth/password`,
  `AGENT_LOGIN_EMAIL` / `AGENT_LOGIN_PASSWORD`); no Google or dev sign-in in the inbox UI; customers see
  “This dashboard is for the support team” + sign out; API-offline screen with retry.
- Layout: ≥1280 rail · list · thread · customer panel; 768–1279 panel as slide-over drawer;
  <768 list → full-screen thread (back button) → details drawer. No overflow at 360 px.
- List: tabs All / Unassigned / Mine / Closed with counts, debounced search, infinite scroll
  (cursor), rows with avatar, name, “You: ”/agent-name preview, relative time, unread count,
  assignee avatar, live “typing…”.
- Thread: assignee picker (agents with online dots, Assign to me, Unassign), Close / Reopen,
  customer left / team right, other agents’ names, Seen, customer typing, composer with emoji,
  failed-message retry/delete, older history.
- Realtime: one socket per tab; `message.created` / `conversation.updated` update every cached
  list (re-sort, unread, view membership), conversation and thread; counts refetched
  (debounced); on reconnect lists/counts/agents refetched and the open thread caught up.
- URL state: `/c/$conversationId?view=…`. Keyboard: `j`/`k`, `Enter`, `e`, `a`, `Esc` (mobile).
- Notifications: title “(n) LQZ Inbox” (unread conversations), opt-in system notification for
  customer messages while hidden (click opens the conversation).

### Tests

`bun test`: chat-core 81 (schemas, outbox incl. per-conversation, catch-up, timeline, receipts,
typing, inbox re-sort/pagination, unread, urls), chat-ui 8 (emoji insertion at caret, recents,
grid keys), web 8, admin 12 (cache updates across views, shortcuts). Typecheck, Biome and
builds pass for all.

E2E (playwright-core + Chrome, real API + DB, customer on `localhost:3000`, agent on
`127.0.0.1:3001`): customer message appears in the agent list live with unread (~40–55 ms);
opening it shows “Seen” to the customer; typing both ways; agent reply live (~60–75 ms) and
auto-assigned; agent sees “Seen”; close → Closed view, reopen; `e` shortcut; customer message
auto-reopens; launcher badge; screenshots at 1440/1024/375 (admin) and 1440/375 (customer).

### Dashboard (added 2026-12-05)

Rail item → `/dashboard` (full width, no list). Contract [../api/stats-v1.md](../api/stats-v1.md).
Sections: who texted us (today hero, week, month; delta vs the same elapsed time of the
previous period), right now (waiting, unread, unassigned, all-time customers), people per day
(30 days, today in the accent), busiest hours (peak in the accent), first reply time (median,
answered of waits), team this week. Charts are single-series HTML columns with hover tooltips
and a "Show as table" view; loading skeleton, error + retry, empty states.

### Gallery (added 2026-12-05)

Owner's request: photos in team-named categories, managed in the inbox (rail **Gallery**),
shown to signed-in customers at `/chat/gallery`. Contract [../api/gallery-v1.md](../api/gallery-v1.md).

### Not done yet

- Two-agent E2E split (assignment between agents was unit-tested, not driven in a browser).
- Sound for agent notifications (optional in scope).
- Launcher opens `/chat`; the expandable in-page panel on desktop is not built.

### Added 2026-12-09

- Cashout tab, customer-panel cashout controls and players' payout tag ([api/cashout-v1.md](../api/cashout-v1.md)). Mobile apps not yet.

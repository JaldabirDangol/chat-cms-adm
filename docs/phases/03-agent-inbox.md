# Phase 3 — Agent inbox (`apps/admin`)

Status: ⬜ planned. Depends on phase 2.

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

# Phase 5 — Admin management

Status: ⬜ planned. Depends on phase 3.

## Scope

- **Team & roles:** `team_members` table (owner / admin / agent) replaces `AGENT_EMAILS`;
  invite by email, deactivate, change role. Permission matrix enforced server-side.
- **Customers:** list + search; profile with conversation history, account status, sessions.
- **Suspension:** suspend/unsuspend customer → revokes sessions, closes sockets, blocks sign-in.
- **Session revocation:** per session or all.
- **Internal notes** on customers (agents only, never sent to customers).
- **Labels** on conversations; **saved replies**.
- **Audit log:** append-only record of sensitive actions (suspend, revoke, role change, export,
  delete); viewable by owner/admin.
- **Admin account protection:** re-confirm (recent sign-in) for sensitive actions; owner cannot
  be removed by admins; last owner protected.
- **Settings:** business hours text, auto-reply message (optional).
  ✅ 2026-12-06 (early, owner's request): Settings page with **chat history retention**
  ([api/settings-v1.md](../api/settings-v1.md)). Any agent can change it until roles exist;
  restrict it to owner/admin when the roles above are built.
  ✅ 2026-12-06 (early, owner's request): **Live wins banner** switch + **Live** page where
  agents add/delete wins ([api/live-wins-v1.md](../api/live-wins-v1.md)). Same role note.
- ✅ 2026-12-06 (early, owner's request): **Quiet players** page (rail **Quiet**): players who
  haven't written for 7/14/30/60/90 days, linking to their chat
  (`GET /api/agent/customers/quiet`, [api/agent-v1.md](../api/agent-v1.md)). First piece of the
  "Customers" list above.
- ✅ 2026-12-07 (early, owner's request): **Visitors** page: website visitors and website/app
  use in chat ([api/visitors-v1.md](../api/visitors-v1.md)).
- ✅ 2026-12-07 (early, owner's request): **Message quiet players** by chat or email from the
  Quiet page, web and team app, with team-wide **saved messages** (the "saved replies" above, for
  outreach) ([api/outreach-v1.md](../api/outreach-v1.md), migration 0020). Only players quiet
  15+ days; 15-day cooldown per channel. Email needs an SMTP provider (owner).
- ✅ 2026-12-07 (early, owner's request): **Export** page (web only): dashboard, visitors and
  customers as CSV ([api/export-v1.md](../api/export-v1.md)). Customer downloads are logged;
  move that into the audit log when it exists.
- Confirmation dialogs for every destructive action.

Original brief items "password recovery" and "admin-initiated password reset" are **dropped**:
customers sign in with Google, so no passwords exist ([../DECISIONS.md](../DECISIONS.md)).

## Tests

Full permission matrix per role × endpoint; audit entry for every sensitive action; suspension
blocks login and live sockets; last-owner protection.

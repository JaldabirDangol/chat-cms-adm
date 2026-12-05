# Phase 6 — Notifications

Status: ⬜ planned. Depends on phases 3–4. (In-tab notifications already exist from phase 2.)

## Scope

- **Web push** (site closed): service worker, VAPID keys, `push_subscriptions`, subscribe from
  an explicit control, unsubscribe, expired-subscription cleanup.
- **Customer offline notifications:** agent reply while the customer has no live socket → push;
  if no push subscription and still unread after N minutes → email (transactional provider,
  chosen then).
- **Agent notifications:** new conversation / unassigned waiting too long / message in an
  assigned conversation.
- **Preferences:** per user push / email on-off; quiet hours for agents.
- **Delivery worker:** background goroutine (or separate process) reading a DB job table —
  retries with backoff, idempotent per message.
- Never notify about a message the user has already read; never include sensitive content
  beyond a short preview.

## Tests

Subscription lifecycle, "no push when active", preference respect, retry/backoff, idempotency,
email fallback timing.

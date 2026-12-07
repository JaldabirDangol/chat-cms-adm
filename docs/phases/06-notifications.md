# Phase 6 — Notifications

Status: 🟡 push to the Android apps built 2026-12-07 ([api/push-v1.md](../api/push-v1.md)), with the
queue and delivery worker. Not built: web push, email fallback, quiet hours, "waiting too long".
(In-tab notifications already exist from phase 2.)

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

# Real-time messaging & reliability

Goal: messages feel **instant**, are **never lost**, and are **never duplicated** — across
flaky networks, reloads, server restarts and multiple tabs/devices.

Contract details: [../api/chat-v1.md](../api/chat-v1.md).

## Guarantees

| Guarantee | How |
|---|---|
| Durable | A message is acknowledged only after its DB transaction commits |
| No loss on the client | Persistent outbox; item removed only after server ack |
| No duplicates | Client-generated `clientId`; unique `(sender_id, client_id)`; retries return the original |
| No gaps | Catch-up with `after=<last id>` on every (re)connect; events are hints, the DB is truth |
| Ordered | `(created_at, id)` ordering; `created_at = clock_timestamp()` |
| Instant | Optimistic render on send; WebSocket push to the other side right after commit |
| Honest status | UI shows sending / failed / connection state; never claims "delivered" without an ack |

## Send path

```
Client                                   API                                  DB            Other clients
──────                                   ───                                  ──            ─────────────
1. clientId = randomUUID()
2. write {clientId, body} to outbox
3. render optimistic bubble ("sending…")
4. POST /messages {body, clientId} ───►  5. auth, Origin, rate limit, validate
                                          6. INSERT … ON CONFLICT (sender_id, client_id)
                                             DO NOTHING; re-select if conflict ──►  commit
                                     ◄─── 7. 201 (new) / 200 (existing) {message}
8. replace bubble by clientId,            9. hub.publish(message.created) ──────────────────►  merge by id
   remove from outbox
```

Failure handling:
- Network error / timeout / 5xx / 429 → keep in outbox, retry with backoff (and on `online`,
  focus, reconnect, page load). Same `clientId` → safe.
- 4xx validation → mark failed; user can edit/retry or delete. Never silently dropped.
- Server crash after commit but before response → retry returns the existing message (200).

## Receive path

- Socket event `message.created` → merge into the query cache by `id`; if it matches a pending
  `clientId`, replace the optimistic bubble.
- On connect/reconnect: `GET …/messages?after=<newest id>` until `hasMore=false`, then apply
  buffered live events. Because events are only hints, a dropped event cannot cause loss.

## WebSocket hub (server)

- One goroutine pair per connection; per-connection buffered queue.
- Queue full (slow client) → **close the connection** (1013) instead of dropping events; the
  client reconnects and catches up.
- Ping every 25 s; close after 60 s without frames; write timeout 10 s.
- Auth: session cookie + same-origin `Origin` on upgrade. Logout/revocation closes that user's sockets.
- Routing: customers get their own conversation; agents get all (phase 3: assignment-aware).
- Graceful shutdown: close with 1001 → clients reconnect to the new instance and catch up.

## Client connection manager

- States: `connecting` → `online` → `offline`/`reconnecting`.
- Backoff with jitter 0.5 s → 15 s cap; immediate retry on `online` and tab visible.
- Application ping every 25 s.
- One socket per tab. (Optional later: `BroadcastChannel` to share one socket across tabs.)

## Notifications (current scope)

- Tab hidden + message from the other side → unread count in `document.title` and, if the user
  opted in, a system `Notification` (tag = conversation id). Cleared when visible.
- Site closed → web push in [phase 6](../phases/06-notifications.md).

## Coming in phase 4

| Feature | Design |
|---|---|
| Typing | Client → `typing.start` (throttled 3 s) over WS; server fans out ephemeral event; expires after 5 s. Not persisted. |
| Presence | Online = ≥1 live socket; fan out `presence.changed` on first connect / last disconnect (debounced 10 s). |
| Read receipts | `message_receipts(user_id, conversation_id, last_read_message_id)`; `POST …/read`; event `receipt.updated`. Monotonic — never moves backwards. |
| Unread counts | Computed from `last_read_message_id` vs latest message; returned in conversation lists. |
| Attachments | Upload first (`POST /attachments` → id), then send message referencing ids. Same idempotency rules. |

## Scale-out (not now)

In-memory hub = single API instance. With two or more instances: publish `message.created`
via `pg_notify('chat', id)` after commit; each instance LISTENs and fans out to its sockets.
Clients already tolerate missed events via catch-up, so no sticky sessions or broker needed.

## Testing the guarantees

See [../TESTING.md](../TESTING.md#reliability-tests): concurrent duplicate sends, kill-and-retry,
offline outbox replay, reconnect catch-up, slow-consumer close, ordering under load.

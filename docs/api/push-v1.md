# Push API v1 — notifications for closed apps (Android)

Phase 9 step 11 / phase 6. Same conventions as [chat-v1.md](chat-v1.md) (errors, auth). Change
this file first, then api, mobile-kit and the apps.

## Decisions

- **Firebase Cloud Messaging directly** from the Go API (HTTP v1), no Expo push service. Off
  until `FCM_CREDENTIALS_FILE` is set; the apps then keep showing local notifications while
  they run.
- **A device belongs to a session** (one per session), because all team phones share one user.
  Signing out, revoking the session, or its expiry stops the pushes of that phone only.
- **Who gets a push:** a customer message → every signed-in team phone; a team message → that
  customer's phones. Never the sender's side.
- **Not for read messages.** A push waits 3 seconds and is dropped if that side has read the
  message by then (on any device). One notification per conversation, like Messenger: each push
  lists **every unread message** from the other side (the newest 6, oldest first, one per line;
  "+N earlier messages" above them when there are more), and replaces the previous notification.
  Owner's request 2026-12-07; before, it showed only the newest message.
- **The server doesn't look at sockets.** Android freezes background apps while their socket
  still looks alive, which would lose notifications. The app hides a push that arrives while it
  is in the foreground (its socket shows the message), and shows no local notification in the
  background once it is registered.
- **App icon count** (owner's request 2026-12-11): each push carries `badge`, the number the
  launcher shows on the app icon, like other messaging apps. Team phones: conversations with
  unread customer messages (the inbox's Unread count). Customers: unread team messages. The app
  also sets the number itself while it runs, and clears it when everything is read or on sign-out.
  Launchers that show only a dot, or nothing, ignore the number.
- **Content:** title = the support name (customers) or the customer's nickname/name (team), with
  "· 3 new messages" when more than one is unread; text = one line per message, each at most 120
  characters (a photo or file is "Sent a photo" etc.). Google's servers carry this text.

## Endpoints (signed in, any role, app sessions only)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/me/push-device` | `{ "token": string, "sound": boolean }`: the phone's FCM token (1–4096 printable ASCII characters, no spaces) and whether to use the channel with sound. → `{ "enabled": boolean }`; `false` = push isn't configured on this server and nothing was stored. Call again when the token or the sound switch changes. A token moves to the session that registered it last. Web sessions → 403; bad token → 422. |
| POST | `/api/me/push-device/delete` | Stop pushes to this session's phone. 204, idempotent. |

## FCM message (data-only, high priority, kept 24 h)

`title`, `message` (preview), `tag` (conversation id: replaces the previous notification and is
the id the app dismisses), `channelId` (`messages` or `messages-silent`), `color`, `vibrate`,
`sound`, `badge` (the app icon count, as a decimal string), and `body` =
`{"conversationId": "…"}` (what a tap opens). Key names are those
expo-notifications reads on Android.

## Delivery

`push_pending` holds one row per device and conversation, written in the same transaction as the
message. A worker in the API process sends due rows. Temporary failures (network, 429, 5xx) are
retried with backoff, 5 attempts. A token Firebase reports as unregistered is deleted.

## Database — migration 0017

```
push_devices  id, session_id unique → sessions (cascade), token unique, sound, created_at, updated_at
push_pending  (device_id, conversation_id) pk, run_after, attempts, version
```

## Configuration

`FCM_CREDENTIALS_FILE`: path of a Firebase service-account key (JSON). Secret; never in git. Setup
steps: [OPERATIONS.md](../OPERATIONS.md) "Push notifications".

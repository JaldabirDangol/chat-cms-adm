# Phase 9 — Mobile app

Status: ⬜ planned (last).

## Scope

- React Native + Expo app `apps/mobile`, customer side first.
- Google sign-in (native), token/session handling suitable for mobile (API gains a
  bearer-session mode; cookies remain for web).
- Chat with the same reliability layer (shared `packages/api-client` logic: outbox in
  device storage, catch-up, idempotency).
- Attachments (camera/gallery), push notifications via Expo / FCM / APNs.
- App Store and Play Store preparation (icons, privacy labels, review notes).

## Tests

Shared logic tests reused; device tests on iOS and Android; push delivery.

## Progress

- 2026-12-07: main flows of both Android apps checked on an emulator and polished. What was
  fixed, checked and is still open: `docs/STATUS.md`.
- 2026-12-07: files in a chat open; live wins list (customer app); quiet players and the chat
  history limit (team app); player pictures in live wins, note in the chat header, rules as cards.
- 2026-12-08: team app: Dashboard has a **Chats | Visitors** switch (the web inbox's Visitors
  page); a hidden **vault** of team notes behind its own PIN, opened by holding the Inbox title
  for 3 seconds ([api/vault-v1.md](../api/vault-v1.md)). Not yet checked on an emulator or phone.
- 2026-12-11: **unread count on the app icon** (both apps, owner's request): every push carries
  the count ([api/push-v1.md](../api/push-v1.md)); the apps keep it in step while they run and
  clear it on sign-out. Team = conversations with unread messages; customer = unread messages.
  Not yet checked on a phone.

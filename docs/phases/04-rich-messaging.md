# Phase 4 — Rich messaging

Status: 🟡 in progress. Attachments done 2026-12-05 ([api/attachments-v1.md](../api/attachments-v1.md));
typing, receipts, unread counts, emoji and launcher were delivered in phase 3. Remaining:
`system` messages, auto-linking, image thumbnails, Spaces tried against a real bucket.

## Scope

| Feature | Notes |
|---|---|
| Typing indicators | Ephemeral WS events, throttled, auto-expire 5 s |
| Agent presence (online/offline) | First connect / last disconnect, debounced |
| Read receipts | `message_receipts`, monotonic `last_read_message_id`, ✓ / ✓✓ icons |
| Server-side unread counts | In conversation lists and the launcher badge |
| Image uploads + previews | Private Spaces, signed URLs ≤ 5 min, EXIF stripped, thumbnails |
| File attachments | Allowlist by sniffed type, size limits |
| Message types | `text`, `image`, `file`, `system` (e.g. "Ann joined") |
| Emoji picker | Lightweight, lazy loaded; native emoji rendering |
| Chat launcher | Floating button on all pages (desktop panel / mobile → /chat), unread badge |
| Links | Auto-link with `rel="noopener noreferrer nofollow"` |

Design: [../architecture/REALTIME.md](../architecture/REALTIME.md#coming-in-phase-4),
security: [../SECURITY.md](../SECURITY.md#attachments-phase-4).

## Tests

Receipt monotonicity, typing expiry, upload validation (spoofed types, oversize, SVG rejected),
signed URL authorization (other customer → 403/404), attachment idempotency, launcher on mobile.

## Done when

Customers and agents can exchange images/files safely, see typing/seen/presence, and nothing is
publicly reachable without authorization.

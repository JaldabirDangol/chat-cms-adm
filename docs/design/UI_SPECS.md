# UI specifications

Screen-level specs for the website, customer chat and agent dashboard. Tokens, type and
general rules are in [../DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md).

Direction: **Gaming Tech × Premium SaaS × Editorial** — distinctive like a gaming brand,
restrained like a serious business tool.

## Website (`apps/web`) — phase 1 ✅

| Page | Composition |
|---|---|
| Home | Asymmetric hero (headline + crown emblem in HUD frame) · editorial intro (label column + statement) · "How it works" numbered rows (not cards) · updates (CMS, honest empty state) · closing band → chat |
| About | Page header · story (label column + body) · values as a hairline grid · CTA |
| Chat | See below |
| 404 | Big magenta "404" + headline + back pill |

Navigation: badge + wordmark; text links with a small gold crown over the active one; "Chat" is a
gold pill. Full-screen menu on mobile (big display links), closes on Escape / navigation.

## Customer chat (`/chat`)

**Signed out:** sign-in panel — heading, short copy, "Continue with Google"; dev sign-in form
clearly labelled (development only); error state if the API is unreachable.

**Layout (since 2026-12-05, same as the agent inbox):** full viewport, no site header or footer.
≥1280: navigation rail (logo, Home / About / Chat with labels under the icons, account menu at
the bottom) · thread · details panel. 768–1279: rail · thread, details as a slide-over drawer.
<768: no rail; the thread header has a back button to the website and a details button.
Signed-out and error screens get a phone-only top bar (back + logo).
**Gallery** (`/chat/gallery`, signed in, same rail with a Gallery item; image icon in the chat
header on phones): header like the thread's; category tabs (All + categories with photos,
counts); masonry grid at natural aspect ratios; full-size viewer (`<dialog>`, counter,
←/→, Esc). Not linked from the public site. Rail item style is shared
with the inbox (`@lqz/chat-ui/Rail`).

**Signed in** with
- Header: support avatar (crown), the team name (`SUPPORT_NAME`, “Lucy Queen Zone”),
  connection status dot, details toggle (below 1280).
- Details panel: support team + status, your account, alerts (message sound switch,
  browser notifications on / turn on / blocked), “How this chat works” notes, website links
  (phones), sign out.
  Agents' replies are labelled with the team name, never an agent's name.
- Thread: customer bubbles right, agent bubbles left with avatar; grouping of consecutive
  messages; day separators; timestamps; sending / failed + retry; load older at top;
  auto-scroll only when near bottom; empty state for new conversations.
- Composer: autosizing textarea (≤ 6 lines), Enter sends, Shift+Enter newline, counter near 4000.

**Signed in — mobile:** full-screen (`100dvh`), composer fixed at bottom with safe-area inset,
usable with the keyboard open, ≥ 44 px targets, no horizontal overflow at 360 px.

**Phase 4 adds:** attachment button + previews, emoji picker, typing indicator (three-dot,
reduced-motion safe), read receipts (✓ sent / ✓✓ seen as icons, not emoji), agent presence.

**Phase 4 launcher:** compact floating button on all pages (desktop) opening an expandable
panel; on mobile it navigates to `/chat`. Unread badge.

## Agent dashboard (`apps/admin`) — phase 3+

Business-Suite-style, productivity first.

**Desktop (≥ 1280):** four zones
1. **Sidebar** (narrow): Inbox, Unassigned, Assigned to me, Customers, Notifications, Team, Settings; agent avatar + status.
2. **Conversation list**: avatar, name, last message preview, time, unread dot, assignee, labels; search + filter.
3. **Thread**: same bubble system as customer (sides swapped), composer with saved replies (`/` shortcut), assign action in header (conversations are not closed from the inbox since 2026-12-05). Composer attaches photos/files (button, paste, drag and drop); attachments render as inline images or download cards on both sides.
4. **Customer panel**: profile (name, email, avatar, since), account status, sessions, notes, labels, past activity.

**Tablet:** sidebar collapses to icons; customer panel becomes a drawer.
**Mobile:** list → full-screen thread → customer drawer.

List tabs: All · Unread · Unassigned · Mine.

**Gallery** (rail item, full width): categories list (select; on the selected row move up/down,
rename inline, delete with a confirm dialog stating the photo count) + "New category" field;
the selected category's photos as a square grid with "Add photos" (multi-select, drag and
drop, per-file progress/errors); per photo "Move to…" select and delete (confirm).

**Rail:** every item is an icon with a small label under it (Inbox, Dashboard, Gallery); accent bar on
the active item; unread badge on Inbox.

**Dashboard** (rail item, full width): `[ 01 ]`-style section labels; asymmetric "who texted us"
block (today as the one hero figure, week and month beside it); hairline-divided stat cells;
single-series column charts in neutral grey with the current/peak column in the accent;
deltas carry an arrow + text, never colour alone; every chart has a table view.

Keyboard: `j/k` move between conversations, `Enter` open, `a` assign to me,
`/` saved replies, `Esc` back. Visible focus everywhere.

**Customer profile view (phase 5):** info · conversation history · status (active/suspended) ·
sessions with revoke · internal notes · audit history (authorized roles). Destructive actions
behind confirmation dialogs stating the consequence.

## States (every screen)

Loading (skeletons matching layout) · empty (what will appear and why) · error (what happened +
retry) · success (subtle confirmation). Never a blank screen.

## Motion

Page fades, button press scale (0.98), drawer/sidebar slides, message entrance (220 ms rise),
typing dots, notification entrance, skeleton shimmer. All disabled under
`prefers-reduced-motion`.

## Components inventory

| Component | Used by | Phase |
|---|---|---|
| Button / ButtonLink, SectionLabel, PageHeader, EmptyState, Logo | web | 1 ✅ |
| Message bubble, message group, day separator, composer, connection status, sign-in panel | web chat | 2 |
| Avatar, Badge, Skeleton | web, admin | 2–3 |
| Conversation item, sidebar nav, customer panel, Drawer, Dialog, Tooltip | admin | 3 |
| Attachment preview, emoji picker, typing indicator, receipt ticks, launcher | both | 4 |

Shared components move to `packages/ui` when the admin app needs them (phase 3).

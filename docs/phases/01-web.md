# Iteration 1 — Customer website

Status: **in progress** — pages, design tokens, logo, draft content and the customer **Chat** page done. Mino wiring pending.

## Decisions (2026-12-05)

- Business: **Lucy Queen Zone**, gaming.
- Logo: the owner's round badge (2026-12-06; was a crown mark we designed). Files in `public/brand/`, wordmark in `apps/web/src/components/Logo.tsx`; identity in [../DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md).
- Copy is **draft**, written by us, in `apps/web/src/content/site.ts`. No stats, reviews or contact details invented; empty fields render honest empty states.
- Mino content model: decided later. Until then the site reads the local content file.
- No contact form this iteration.
- **Contact page replaced by Chat (`/chat`)** — customers sign in and message the team (contract: `docs/api/chat-v1.md`).
- Monorepo with **bun** workspaces (`apps/*`, `packages/*`).
- TanStack Query and Zod added with the chat (also used for Mino later).

## Built so far

- `apps/web`: TanStack Start + Tailwind v4, design tokens in `src/styles.css`, self-hosted fonts.
- Header (desktop nav + full-screen mobile menu, Escape/route-change close), footer, skip link, 404.
- Home (hero, intro, offerings, updates empty state, closing band), About, Chat.
- Chat (`src/routes/chat.tsx`, `src/components/chat/`, `src/lib/`):
  - API client (`lib/api/`): same-origin `fetch` wrapper with typed `ApiError`, Zod schemas, one function per endpoint.
    Dev server proxies `/api` (incl. WebSocket) to `localhost:8080`.
  - One QueryClient per router (per request on the server); chat data is client-only — SSR renders a skeleton.
  - Signed out: Google button (if enabled), clearly labelled dev sign-in (if `devLogin`), `?auth_error=1` banner,
    "Chat is offline" state with retry when the API is unreachable.
  - Signed in: Messenger-style thread — grouped bubbles, day separators, timestamps (Intl), load older on scroll,
    stick-to-bottom only when near bottom, "New messages" jump, empty state, autosizing composer (Enter/Shift+Enter,
    4000-char counter), connection status (connection, not agent presence), notifications toggle, sign-out menu.
  - Reliability: persistent per-user outbox in localStorage (retry with backoff on reconnect/online/load/focus, same
    `clientId`; 4xx → failed with Retry/Delete), gap-free `after=` catch-up on every (re)connect, dedupe by `id`,
    optimistic → confirmed by `clientId`. WebSocket with 25 s ping, pong timeout, backoff 0.5 s → 15 s with jitter.
  - Notifications: unread count in the tab title while hidden; system notification only after the user enables it.
  - Mobile: full-screen under the header (`100dvh`), composer pinned with safe-area padding, footer hidden on `/chat`.
- Tests: `bun test` (content invariants, nav, Zod schemas, fetch wrapper, message merge/catch-up, outbox, timeline
  grouping, unread/title, URL/backoff helpers). Checks: `bun run typecheck`, `bun run check`, `bun run build`.

## Goal

A polished, responsive customer website in `apps/web` (TanStack Start) whose content comes
from Mino. No Go platform backend yet; no customer accounts yet.

## Scope

In:
- Project setup: TanStack Start, TypeScript, Tailwind, TanStack Query, design tokens, fonts.
- Pages: Home, About, Chat (was Contact).
- Sections: navigation (responsive), hero, business introduction, services/features,
  selected CMS content, contact section, footer.
- Mino integration: server-side fetch of published content with a read-only token; typed
  responses validated with Zod.
- Loading, empty and error states (e.g. Mino unreachable, content missing).
- Chat launcher **shell** only (see open question 4).
- Dockerfile for `apps/web`.
- Tests: content mapping/validation unit tests; basic render tests of pages.

Out (later iterations): Go backend, login/registration, working chat, admin dashboard.

## Proposed Mino content model (site: TBD)

| Content type | Kind | Fields (draft) |
|---|---|---|
| `site-settings` | single | business name, tagline, logo, contact email/phone/address, social links |
| `home-page` | single | hero heading, hero text, hero media, intro, featured services (relation) |
| `about-page` | single | heading, body (rich text), media |
| `services` | collection | title, slug, summary, body, icon/media, order |
| `contact-page` | single | heading, text, contact details |

Final shape depends on what already exists in your Mino install.

## Contact form

Without the Go backend there is nowhere to store submissions. Options: show contact details
only (mailto/tel) in this iteration, and add the form when the backend lands.

## Done when

- All pages render real Mino content on 360px → wide desktop with no horizontal overflow.
- Mino-down and empty-content cases show proper states, not crashes.
- Token never reaches the browser bundle.
- Tests pass; `docker build` works; docs updated.

## Open questions

1. What does Lucy Queen Zone actually offer (game top-ups, a store, tournaments, a community…)? The "What we do" list is a guess.
2. Real contact channels (email, phone, Discord, socials) to list on the Contact page.
3. Chat launcher before chat exists: hidden for now (current) or shown disabled?
4. Should this folder become a git repo (`git init`)?

## Remaining in this iteration

- Chat: verify end-to-end against the real Go API (dev login, Google, WS, `after=` catch-up); agent inbox UI; web push
  (service worker + VAPID) in the notifications phase.

- Replace draft copy with real answers to the questions above.
- Mino integration once the content model is decided (server-side fetch, Zod validation, TanStack Query).
- Dockerfile for `apps/web`.

## 2026-12-06 — Home page motion

Scroll choreography below the hero, ported from the owner's Nexora redesign (GSAP + Lenis; see
DECISIONS.md and DESIGN_SYSTEM.md → Motion). Hero untouched. Reusable on other pages via the
same `data-reveal…` attributes.
Extended the same day to every website page (`<PageMotion>` + `usePageMotion()`), with CSS app
motion for the chat and the agent inbox.

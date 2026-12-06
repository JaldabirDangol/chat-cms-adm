# Design system

Direction: **Royal night casino — "Lucy's Queen Zone"**, derived from the owner's logo
(`docs/brand/logo-original.png`, decided 2026-12-06). Applies to the website, chat and agent inbox
(one shared token file: `packages/chat-ui/src/theme.css`).

Scene: players on a phone late in the evening, between games, wanting a quick, trustworthy answer
about a top-up or cashout. Dark surfaces, warm gold light, a little Vegas glamour, never noisy.

## What the logo gives us

| Logo element | Becomes |
|---|---|
| Grungy royal-violet background | Plum-black surfaces; `.velvet` glow + faint grain |
| Gold crown, coins, "ZONE" | `accent` gold: primary actions, active state |
| Magenta brush "QUEEN" | `accent-2` magenta: links, focus, one emphasis per view; `queen` for fills (unread badges, 404) |
| Cream badge ring, white "LUCY'S" | `ink` text colour; framed panels |
| Round badge, coins | Pill buttons, round avatars, coin-edge dashed rings |
| Slot machine "777" | Slot-reel step numbers on the home page |
| Money green / reel red | `success` / `error` |

## Character

Do: deep plum surfaces, chunky confident headings, gold used for what you can press, magenta as
a rare accent, round shapes, real imagery (the badge, game covers), one signature flourish per
page at most (hero badge, reels).

Avoid: lime/HUD "gaming tech" details (removed: corner ticks, `[ 01 ]` mono labels, numbered
nav), kickers above every section, side-stripe borders, gradient text, glassmorphism, identical
card grids, fake stats/testimonials, emoji as icons, "online" indicators we can't back up.

## Color tokens

| Token | Value | Use |
|---|---|---|
| `bg` | `#140E1D` | Page background |
| `bg-2` | `#1B1328` | Alternate sections, rails, footer |
| `surface` | `#241933` | Panels, other-person bubbles, inputs |
| `surface-2` | `#2E2142` | Raised chips, initials avatars |
| `violet` | `#6B3BA6` | Own chat bubbles (at 40%), glows |
| `accent` | `#F5C23A` | Primary actions, active state. Text on it is `bg` (11.4:1) |
| `accent-hi` | `#FFD769` | Hover of gold actions |
| `accent-2` | `#F25CC0` | Links, focus ring, rare emphasis (6.4:1 on bg) |
| `queen` | `#C81B9A` | Filled magenta: unread badges (white text 5.2:1), 404 numeral |
| `ink` | `#F4ECDF` | Primary text (16:1) |
| `ink-2` | `#B3A6C4` | Secondary text (8.3:1) |
| `ink-3` | `#8D7FA0` | Placeholders, fine print (5.1:1 on bg) |
| `line` / `line-strong` | lilac at 11% / 22% | Hairlines, outlines |
| `success` / `error` / `warning` | `#6FD08C` / `#FF6B7D` / `#FF9F4A` | Status |

## Typography

| Role | Font |
|---|---|
| Display / headings | **Bricolage Grotesque** (variable, opsz), weights 700–800 |
| Body / UI | Inter |
| Data (dashboard axes only) | JetBrains Mono; elsewhere numbers use Inter `tabular-nums` |

Headings: `font-extrabold` for page titles, `font-bold` for section and card titles, tracking no
tighter than `-0.035em` (hero `-0.022em`). Labels (`.label`): Inter 600, 0.75rem, uppercase,
0.12em tracking; used for metadata and a few kickers, not above every section. Self-hosted
(`@fontsource-variable`).

## Shape & surfaces

Radius scale is overridden in `@theme`: `md` 10px, `lg` 14px, `xl` 20px, `2xl` 28px.
Primary/secondary CTAs and chips are **pills** (`rounded-full`); bubbles 18px; composer 22px.

- `.frame`: framed panel (hairline, 20px radius, faint gold top light). Replaces `.ticks`.
- `.velvet`: violet + magenta glow with grain, on a pseudo-element. Replaces `.dot-grid`.
- `.closing-panel` (website): the home closing call to action. Plum gradient lit gold behind
  the button and magenta low left, 14px radius, hairline border, gold top hairline that draws
  in; heading + muted second line on the left, gold pill with an arrow chip on the right
  (full width on phones). The old bulb ring (`.marquee`) was removed as too busy (owner, 2026-12-06).
- `CrownPip` (`apps/web/src/components/ui.tsx`): small crown used as a kicker and active-nav mark.
- `BrandBadge` (`packages/chat-ui/src/BrandBadge.tsx`): the round logo; files in each app's
  `public/brand/` (128, 360, 720 px WebP; 32/64 px favicons; 180 px touch icon).

## Components

Button (gold pill primary, outlined pill ghost), Navigation (text links + gold "Chat" pill,
crown pip on the active item), Logo (badge + "LUCY'S / Queen Zone" wordmark in logo colours),
Rail (active item: gold icon + label, no box), Message bubble (own: violet; other: surface),
Composer (pill field, round gold send), Empty state (`.frame.velvet`), Skeleton, Dialog, Drawer.

## Motion

Two kinds, by place:

### Website pages (Home, About, Rules & Games, 404, header, footer)

Lenis smooth scrolling (mouse wheel; touch keeps native scroll) and GSAP scroll reveals, ported
from the owner's Nexora redesign. Code: `apps/web/src/lib/motion/`.

- Easing: `power3.out` for reveals, `expo.out` for headings and wipes (match `--ease-out-quart`
  / `--ease-out-expo`). Durations 0.7–1.3 s: fast start, long settle.
- Distance: 40 px rise (24 px on phones). Parallax ≤ 18 px, desktop only.
- `<PageMotion>` in the root layout runs it for every page; each page calls `usePageMotion()`
  (builds after the page hydrates). Pages opt in with attributes:
  `data-reveal="label|heading|up|line|wipe"`, `data-reveal-item` (staggered batch),
  `data-reveal-item="pop"` (scale pop, game circles), `data-parallax`, `data-shine` (one sheen over the gold button on arrival).
- Mouse only: `data-magnetic` (≤ 8 px pull), `data-spotlight` + `.spotlight` (gold glow following
  the cursor). Home step reels roll in and spin once on hover (`useReels`).
- Header frosts once scrolled, tucks away scrolling down past 480 px, returns on scroll up or
  keyboard focus. Nav labels roll on hover (`.roll`). Gold buttons sweep a light on hover.
- Nothing is hidden before hydration; without JavaScript the page reads normally.
- **Home hero** keeps its own CSS entrance (badge lands, dashed rim turns).

### Apps (customer chat + agent inbox)

CSS only, in the shared `theme.css`: short (160–420 ms), feedback for state changes, nothing
waits on scroll. `.view-in` (a view or pane settles in; key it by what it shows), `.stagger`
(children rise in turn on mount: lists, dashboard tiles, gallery grids, sign-in panel),
`.badge-pop` (unread counts; key by the count so each change pops), `.select-tab` (gold tab on
the selected conversation), `.bar-grow` (chart columns), `.slide-down` (status/scam banners),
`.alert-in` (scam alert ring), `.pop-in` / `.pop-in-down` (menus), `.msg-in` (messages).
Dashboard figures count up (`CountUp` in chat-ui; screen readers get the exact value). Rail
icons lift on hover. Chat launcher rises in after the page settles.

New entrance animations use `backwards` fill so they never block hover/press transforms.
Everything stops for `prefers-reduced-motion` (no Lenis, no reveals, no delays, no hiding header).

## Responsive

Mobile-first: 360px → large mobile → tablet → desktop → wide. No horizontal overflow.
Touch targets ≥ 44px. The hero badge shows above the heading on phones. Chat: full-screen on
mobile with fixed composer; rail on tablet/desktop.

## Quality bar

Loading, empty, error and success states everywhere. Semantic HTML, visible magenta focus ring,
WCAG AA contrast (values above checked). Presentation separate from business logic.

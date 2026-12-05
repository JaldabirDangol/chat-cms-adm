# Design system

Direction: **Gaming Tech × Premium SaaS × Editorial Design.**
Distinctive enough to feel like a gaming-tech brand, restrained enough to feel like a serious
business platform. Applies to the website, chat and admin.

## Character

Do: dark sophisticated surfaces, strong editorial type, confident whitespace, asymmetric but
intentional layouts, precise alignment, small gaming-inspired details (mono labels, corner
ticks, status dots), restrained neon accents, varied section compositions.

Avoid: generic SaaS landing pages, heavy gradients, glassmorphism everywhere, random floating
decoration, over-rounded cards, emoji as icons, oversized glowing buttons, repeated three-card
rows, fake stats/testimonials, generic AI illustrations.

## Color tokens (dark — primary)

| Token | Value | Use |
|---|---|---|
| `bg` | `#101114` | Page background |
| `bg-2` | `#17191E` | Secondary sections |
| `surface` | `#1B1D22` | Elevated surfaces, panels |
| `accent` | `#D7FF45` | Primary actions, active state, status — **use sparingly** |
| `accent-2` | `#527BFF` | Links, secondary emphasis, focus |
| `text` | `#F4F4EF` | Primary text |
| `text-2` | `#92949D` | Secondary text |
| `border` | `rgba(255,255,255,0.09)` | Hairlines |
| `success` / `error` / `warning` | accessible green / red / amber | Status (exact values set and contrast-checked during build) |

Text on `accent` is `bg` (`#101114`). Light theme tokens are defined later, only where needed.

## Typography

| Role | Font |
|---|---|
| Display / headings | Space Grotesk |
| Body / UI | Inter |
| Labels / metadata | Monospace (e.g. JetBrains Mono / IBM Plex Mono — pick one) |

Confident headings, never excessively large. Fluid sizes with `clamp()`. Self-hosted fonts.

## Components (built as needed, not up front)

Button, Input, Avatar, Badge, Dialog, Drawer, Tooltip, Navigation, Conversation item, Message
bubble, Message composer, Attachment preview, Customer profile, Empty state, Loading skeleton.

Website iteration needs only: Button, Navigation, section primitives, Empty/Error state,
Skeleton, chat launcher shell.

## Motion

CSS transitions first; Motion for React only if a case needs it. Subtle and purposeful: page
fades, press feedback, drawer/sidebar slides, message entrance, typing dots, notification
entrance, skeletons. Respect `prefers-reduced-motion`.

## Responsive

Mobile-first: 360px → large mobile → tablet → desktop → wide. No horizontal overflow.
Touch targets ≥ 44px. Chat: full-screen on mobile with fixed composer, safe-area and keyboard
handling; floating launcher + expandable panel on desktop.

## Quality bar

Loading, empty, error and success states everywhere. Accessible semantic HTML, visible focus,
WCAG AA contrast. Presentation separate from business logic.

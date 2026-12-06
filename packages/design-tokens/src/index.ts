/**
 * Lucy's Queen Zone design tokens for code that can't read CSS (the Expo apps).
 *
 * The website and inbox use packages/chat-ui/src/theme.css; the values shared with it
 * (color, radius, easing, font families) are checked against that file by
 * tokens.test.ts, so a change in one place fails the tests until the other matches.
 * Rules: docs/DESIGN_SYSTEM.md. Motion for the apps: docs/phases/09-mobile-plan.md §8.
 *
 * Plain values only: no platform code, no dependencies.
 */

/** Night plum surfaces, crown gold actions, queen magenta links/focus, cream text. */
export const color = {
	/** Surfaces: violet-black, each step lifts toward royal violet. */
	bg: "#140e1d",
	bg2: "#1b1328",
	surface: "#241933",
	surface2: "#2e2142",
	violet: "#6b3ba6",

	/** Crown gold: primary actions, active state. Text on it is `bg`. */
	accent: "#f5c23a",
	accentHi: "#ffd769",
	accentDeep: "#c98a12",

	/** Queen magenta: links, focus, one emphasis per view. */
	accent2: "#f25cc0",
	queen: "#c81b9a",

	/** Badge-ring cream text, lilac secondary text. */
	ink: "#f4ecdf",
	ink2: "#b3a6c4",
	ink3: "#8d7fa0",
	line: "rgba(214, 190, 255, 0.11)",
	lineStrong: "rgba(214, 190, 255, 0.22)",

	/** Money green, 777 red, marquee orange. */
	success: "#6fd08c",
	error: "#ff6b7d",
	warning: "#ff9f4a",
} as const;

export type ColorToken = keyof typeof color;

/**
 * Font families. The web loads variable fonts; the apps load static weights under
 * these names (React Native can't pick weights from one variable file reliably).
 */
export const font = {
	display: "Bricolage Grotesque",
	sans: "Inter",
	mono: "JetBrains Mono",
} as const;

/** Corner radii in px (theme.css uses rem; 1rem = 16px). Coin-like, the logo is all circles. */
export const radius = {
	sm: 6,
	md: 10,
	lg: 14,
	xl: 20,
	"2xl": 28,
	full: 9999,
} as const;

/** Cubic-bezier control points, same curves as the web (`--ease-*`). */
export const easing = {
	outQuart: [0.25, 1, 0.5, 1],
	outExpo: [0.16, 1, 0.3, 1],
} as const;

/** Durations in ms. `quick` for fades, `base` for most transitions, `slow` for screens. */
export const duration = {
	instant: 100,
	quick: 160,
	base: 240,
	slow: 360,
} as const;

/**
 * Spring settings (mass 1). `snappy`: presses, toggles, the sliding pill. `smooth`:
 * sheets, layout, viewer dismiss. `pop`: only the unread badge and the read tick.
 */
export const spring = {
	snappy: { damping: 20, stiffness: 380, mass: 1 },
	smooth: { damping: 26, stiffness: 220, mass: 1 },
	pop: { damping: 12, stiffness: 260, mass: 1 },
} as const;

/** Movement distances in px for entrances; nothing moves further than 24. */
export const distance = {
	nudge: 8,
	move: 16,
	max: 24,
} as const;

/** Spacing scale in px (4-point grid, matches Tailwind's default steps used on the web). */
export const space = {
	0: 0,
	1: 4,
	2: 8,
	3: 12,
	4: 16,
	5: 20,
	6: 24,
	8: 32,
	10: 40,
	12: 48,
	16: 64,
} as const;

export const tokens = {
	color,
	font,
	radius,
	easing,
	duration,
	spring,
	distance,
	space,
} as const;

/**
 * Brand tokens from @lqz/design-tokens shaped for React Native styles (plain values, no
 * React Native import, so bun can test it). Colors are never redefined here.
 *
 * Fonts: React Native can't pick a weight from one family name reliably, so every
 * weight is its own loaded face (`fonts.ts` loads them; docs/phases/09-mobile-plan.md §2).
 */
import { color, font, radius, space } from "@lqz/design-tokens";

export { color, radius, space };

/** Every font face the apps load, by the name it is registered under. */
export const FONT_FACES = [
	"BricolageGrotesque-Bold",
	"BricolageGrotesque-ExtraBold",
	"Inter-Regular",
	"Inter-Medium",
	"Inter-SemiBold",
] as const;
export type FontFace = (typeof FONT_FACES)[number];

export type FontRole = "display" | "sans";
export type FontWeight = 400 | 500 | 600 | 700 | 800;

const FACES: Record<FontRole, Partial<Record<FontWeight, FontFace>>> = {
	// DESIGN_SYSTEM.md: headings are Bricolage Grotesque 700–800.
	display: {
		700: "BricolageGrotesque-Bold",
		800: "BricolageGrotesque-ExtraBold",
	},
	sans: {
		400: "Inter-Regular",
		500: "Inter-Medium",
		600: "Inter-SemiBold",
	},
};

/**
 * The loaded face for a role and weight; the nearest loaded weight when that exact one
 * isn't shipped (e.g. display 600 → Bold, sans 700 → SemiBold).
 */
export function fontFace(role: FontRole, weight: FontWeight): FontFace {
	const faces = FACES[role];
	const available = (Object.keys(faces).map(Number) as FontWeight[]).sort(
		(a, b) => Math.abs(a - weight) - Math.abs(b - weight) || b - a,
	);
	const best = available[0];
	const face = best === undefined ? undefined : faces[best];
	if (!face) throw new Error(`no font face for ${role}`);
	return face;
}

/** Family names as the web knows them (for docs and the tokens test). */
export const fontFamilies = { display: font.display, sans: font.sans } as const;

/** Minimum hit target (docs/phases/09-mobile-plan.md §8.5: ≥ 44 pt). */
export const MIN_TOUCH = 44;

type TextStyle = {
	fontFamily: FontFace;
	fontSize: number;
	lineHeight: number;
	letterSpacing?: number;
	textTransform?: "uppercase";
	fontVariant?: "tabular-nums"[];
	color: string;
};

/**
 * Text roles (sizes follow the web: body 15 px in chat, labels 12 px uppercase with
 * 0.12em tracking, captions 11 px tabular). Letter spacing is in px (RN has no em).
 */
export const text = {
	display: {
		fontFamily: fontFace("display", 800),
		fontSize: 28,
		lineHeight: 34,
		letterSpacing: -0.6,
		color: color.ink,
	},
	title: {
		fontFamily: fontFace("display", 700),
		fontSize: 20,
		lineHeight: 26,
		letterSpacing: -0.3,
		color: color.ink,
	},
	body: {
		fontFamily: fontFace("sans", 400),
		fontSize: 15,
		lineHeight: 22,
		color: color.ink,
	},
	bodyStrong: {
		fontFamily: fontFace("sans", 600),
		fontSize: 15,
		lineHeight: 22,
		color: color.ink,
	},
	label: {
		fontFamily: fontFace("sans", 600),
		fontSize: 12,
		lineHeight: 16,
		letterSpacing: 1.44,
		textTransform: "uppercase",
		color: color.ink2,
	},
	caption: {
		fontFamily: fontFace("sans", 400),
		fontSize: 11,
		lineHeight: 14,
		fontVariant: ["tabular-nums"],
		color: color.ink2,
	},
} as const satisfies Record<string, TextStyle>;

export type TextRole = keyof typeof text;

/**
 * `#rrggbb` + alpha → `rgba(…)`. For tints of brand colors (the web's `bg-error/10`,
 * `bg-violet/40`) without adding colors to the token set.
 */
export function withAlpha(hex: string, alpha: number): string {
	const m = /^#([0-9a-f]{6})$/i.exec(hex);
	if (!m?.[1]) throw new Error(`withAlpha needs #rrggbb, got ${hex}`);
	const n = Number.parseInt(m[1], 16);
	const a = Math.min(1, Math.max(0, alpha));
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/**
 * Motion presets (docs/phases/09-mobile-plan.md §8), as plain numbers built from the
 * shared motion tokens. Components turn them into Reanimated animations; keeping the
 * numbers here makes the rules testable without a device.
 *
 * - Things a finger moves use springs (`spring.*`); things it doesn't use timings.
 * - Only transform and opacity animate.
 * - Reduced motion is designed, not disabled: moves and scales become a 150 ms crossfade.
 * - The team app ("team" profile) is faster and quieter: `quick` where the customer app
 *   uses `base`, no hero entrances.
 */
import { distance, duration, easing, spring } from "@lqz/design-tokens";

export type MotionProfile = "customer" | "team";
export type EasingName = keyof typeof easing;
export type SpringName = keyof typeof spring;

export type SpringConfig = { damping: number; stiffness: number; mass: number };

/** Reanimated `withSpring` config for a token. */
export function springConfig(name: SpringName): SpringConfig {
	return { ...spring[name] };
}

/** Cubic-bezier points for Reanimated's `Easing.bezier(...)`. */
export function bezier(name: EasingName): [number, number, number, number] {
	const [a, b, c, d] = easing[name];
	return [a, b, c, d];
}

/** Crossfade length that replaces every move/scale under reduced motion. */
export const REDUCED_FADE_MS = 150;

/** Press feedback: scale and dim on touch-down (`snappy`), spring back on release. */
export const press = { scale: 0.97, opacity: 0.92, spring: "snappy" } as const;

/** Where an entering element starts; it animates to opacity 1, no offset, scale 1. */
export type EntranceFrom = {
	opacity: number;
	translateX: number;
	translateY: number;
	scale: number;
};

export type Entrance = {
	from: EntranceFrom;
	duration: number;
	easing: EasingName;
};

export type EntranceKind =
	/** Our sent message: rises 12 px out of the composer, 0.96 → 1. */
	| "send"
	/** A message from the other side: 8 px from the left. */
	| "incoming"
	/** Small UI (pills, banners, rows): 8 px up + fade. */
	| "nudge"
	/** Plain fade. */
	| "fade";

const STILL: EntranceFrom = {
	opacity: 0,
	translateX: 0,
	translateY: 0,
	scale: 1,
};

/** The entrance for `kind`, adjusted for the app's profile and reduced motion. */
export function entrance(
	kind: EntranceKind,
	opts: { profile?: MotionProfile; reduced?: boolean } = {},
): Entrance {
	if (opts.reduced) {
		return { from: STILL, duration: REDUCED_FADE_MS, easing: "outQuart" };
	}
	const team = opts.profile === "team";
	switch (kind) {
		case "send":
			return {
				from: { ...STILL, translateY: 12, scale: team ? 1 : 0.96 },
				duration: team ? duration.quick : duration.base,
				easing: "outQuart",
			};
		case "incoming":
			return {
				from: { ...STILL, translateX: -distance.nudge },
				duration: team ? duration.quick : 220,
				easing: "outQuart",
			};
		case "nudge":
			return {
				from: { ...STILL, translateY: distance.nudge },
				duration: duration.quick,
				easing: "outQuart",
			};
		case "fade":
			return { from: STILL, duration: duration.quick, easing: "outQuart" };
	}
}

/**
 * Failed-message shake: two 6 px shakes, then rest. Offsets in px, each held for
 * `stepMs`. None under reduced motion (the red hairline and text still say it failed).
 */
export function shakeSequence(reduced = false): {
	offsets: number[];
	stepMs: number;
} {
	if (reduced) return { offsets: [], stepMs: 0 };
	return { offsets: [6, -6, 6, -6, 0], stepMs: 50 };
}

/** Receipt tick / unread badge pop: overshoot to 1.15, settle with `spring.pop`. */
export const pop = { peak: 1.15, spring: "pop" } as const;

/** Typing dots: one wave every 1.2 s, dots offset by a fifth of the period each. */
export const TYPING_PERIOD_MS = 1200;
export function typingDotDelay(index: number): number {
	return Math.round((TYPING_PERIOD_MS / 5) * index);
}

/**
 * Whether a message should get an entrance animation: our unsent messages, and anything
 * created after the thread opened (with 1 s slack for clock skew). History that was
 * already there when the screen opened never animates.
 */
export function shouldAnimateMessage(
	m: { createdAt: string; local?: unknown },
	openedAt: number,
): boolean {
	return Boolean(m.local) || Date.parse(m.createdAt) > openedAt - 1000;
}

/** Offline banner waits this long before showing (no flicker on blips). */
export const OFFLINE_BANNER_DELAY_MS = 2000;
/** "Back online" stays this long before collapsing. */
export const BACK_ONLINE_MS = 1200;

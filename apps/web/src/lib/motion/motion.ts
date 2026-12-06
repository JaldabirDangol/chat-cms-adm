import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

if (typeof window !== "undefined") {
	gsap.registerPlugin(ScrollTrigger, SplitText, useGSAP);
}

/**
 * Shared motion system: every scroll reveal and hover response on the
 * website takes its easing, timing and media conditions from here, so the
 * page moves as one system. Values match the CSS tokens in theme.css
 * (--ease-out-quart ≈ power3.out, --ease-out-expo ≈ expo.out).
 */
export const EASE = {
	/** Reveals: fast start, long soft settle. */
	out: "power3.out",
	/** Headings and wipes: the most "expensive" curve. */
	expo: "expo.out",
} as const;

export const DURATION = {
	reveal: 0.9,
	heading: 1.1,
	wipe: 1.3,
} as const;

export const MEDIA = {
	motion: "(prefers-reduced-motion: no-preference)",
	reduce: "(prefers-reduced-motion: reduce)",
	desktop: "(min-width: 1024px)",
	mobile: "(max-width: 767px)",
	finePointer: "(hover: hover) and (pointer: fine)",
} as const;

export type MotionConditions = { [K in keyof typeof MEDIA]: boolean };

/** Pointer effects run only for a real mouse and when motion is welcome. */
export const POINTER_MOTION = `${MEDIA.motion} and ${MEDIA.finePointer}`;

/** Reveal distance in px: full on desktop/tablet, shorter on phones. */
export function revealDistance(mobile: boolean): number {
	return mobile ? 24 : 40;
}

/** Keeps `value` within ±`max`. */
export function clampOffset(value: number, max: number): number {
	return Math.max(-max, Math.min(max, value));
}

/** Pointer position relative to a box, as -1…1 on each axis (0 = centre). */
export function normalisedPointer(
	clientX: number,
	clientY: number,
	box: { left: number; top: number; width: number; height: number },
): { x: number; y: number } {
	if (box.width === 0 || box.height === 0) return { x: 0, y: 0 };
	return {
		x: ((clientX - box.left) / box.width - 0.5) * 2,
		y: ((clientY - box.top) / box.height - 0.5) * 2,
	};
}

export { gsap, ScrollTrigger, SplitText, useGSAP };

import { useEffect, useRef, useState } from "react";

function reducedMotion(): boolean {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** easeOutExpo, the same curve as --ease-out-expo, for 0 ≤ t ≤ 1. */
export function easeOutExpo(t: number): number {
	if (t <= 0) return 0;
	if (t >= 1) return 1;
	return 1 - 2 ** (-10 * t);
}

/** Whole number between `from` and `to` at progress `t` (0…1), eased. */
export function countUpValue(from: number, to: number, t: number): number {
	return Math.round(from + (to - from) * easeOutExpo(t));
}

/**
 * A figure that counts to its value: from 0 on first show, then from the old
 * value whenever it changes (live dashboards). Returns the value to display;
 * pair it with the real value for screen readers. Reduced motion, or no
 * window (server render): the value itself, immediately.
 */
export function useCountUp(value: number, duration = 900): number {
	// Start at 0 in the browser so the first paint doesn't flash the final
	// number (figures here render client-side, after their data loads).
	const [shown, setShown] = useState(() =>
		typeof window === "undefined" || reducedMotion() ? value : 0,
	);
	const from = useRef(0);

	useEffect(() => {
		const start = from.current;
		from.current = value;
		if (start === value || reducedMotion()) {
			setShown(value);
			return;
		}
		let frame = 0;
		const began = performance.now();
		const step = (now: number) => {
			const t = Math.min(1, (now - began) / duration);
			setShown(countUpValue(start, value, t));
			if (t < 1) frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
		return () => cancelAnimationFrame(frame);
	}, [value, duration]);

	return shown;
}

/**
 * Renders a counting figure for sighted users and the exact value for screen
 * readers (which never hear the in-between numbers).
 */
export function CountUp({
	value,
	format = (n) => n.toLocaleString(),
}: {
	value: number;
	format?: (n: number) => string;
}) {
	const shown = useCountUp(value);
	return (
		<>
			<span aria-hidden="true">{format(shown)}</span>
			<span className="sr-only">{format(value)}</span>
		</>
	);
}

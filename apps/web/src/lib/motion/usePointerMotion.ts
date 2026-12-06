import type { RefObject } from "react";
import {
	clampOffset,
	EASE,
	gsap,
	normalisedPointer,
	POINTER_MOTION,
	useGSAP,
} from "./motion";

/**
 * Mouse-only responses (fine pointer, motion allowed):
 *
 *  data-magnetic[="0.25"]  pulled a few px toward the cursor (strength 0–1),
 *                          never more than 8px from its slot
 *  data-spotlight          while the cursor is over it, the element gets
 *                          --spot-x/--spot-y for the `.spotlight` glow in CSS
 */
export function usePointerMotion(
	scope: RefObject<HTMLElement | null>,
	/** Rebuild when these change (the root layout passes the pathname). */
	dependencies: unknown[] = [],
) {
	useGSAP(
		() => {
			const root = scope.current;
			if (!root) return;

			const mm = gsap.matchMedia();
			mm.add(POINTER_MOTION, () => {
				const cleanups: Array<() => void> = [];
				const on = (
					el: HTMLElement,
					type: "pointermove" | "pointerleave",
					fn: (e: PointerEvent) => void,
				) => {
					el.addEventListener(type, fn);
					cleanups.push(() => el.removeEventListener(type, fn));
				};

				for (const el of gsap.utils.toArray<HTMLElement>(
					"[data-magnetic]",
					root,
				)) {
					const strength = Number(el.dataset.magnetic || 0.25);
					const x = gsap.quickTo(el, "x", { duration: 0.6, ease: EASE.out });
					const y = gsap.quickTo(el, "y", { duration: 0.6, ease: EASE.out });
					on(el, "pointermove", (e) => {
						const r = el.getBoundingClientRect();
						x(clampOffset((e.clientX - (r.left + r.width / 2)) * strength, 8));
						y(clampOffset((e.clientY - (r.top + r.height / 2)) * strength, 8));
					});
					on(el, "pointerleave", () => {
						x(0);
						y(0);
					});
				}

				for (const el of gsap.utils.toArray<HTMLElement>(
					"[data-spotlight]",
					root,
				)) {
					let frame = 0;
					let px = 0;
					let py = 0;
					const paint = () => {
						frame = 0;
						const r = el.getBoundingClientRect();
						const p = normalisedPointer(px, py, r);
						el.style.setProperty("--spot-x", `${((p.x + 1) / 2) * 100}%`);
						el.style.setProperty("--spot-y", `${((p.y + 1) / 2) * 100}%`);
					};
					on(el, "pointermove", (e) => {
						px = e.clientX;
						py = e.clientY;
						if (!frame) frame = requestAnimationFrame(paint);
					});
					cleanups.push(() => cancelAnimationFrame(frame));
				}

				return () => {
					for (const fn of cleanups) fn();
				};
			});

			return () => mm.revert();
		},
		{ scope, dependencies, revertOnUpdate: true },
	);
}

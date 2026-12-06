import type { RefObject } from "react";
import { EASE, gsap, MEDIA, ScrollTrigger, useGSAP } from "./motion";

/**
 * Slot-reel numerals for `[data-reel]` items (each holds a `[data-reel-num]`):
 * the numeral rolls down into its window as the item scrolls in, and spins
 * once more on hover, like a pull of the lever. Reduced motion: numerals sit
 * still.
 */
export function useReels(scope: RefObject<HTMLElement | null>) {
	useGSAP(
		() => {
			const root = scope.current;
			if (!root) return;

			const mm = gsap.matchMedia();
			mm.add(MEDIA, (ctx) => {
				const { motion, finePointer } = ctx.conditions as {
					motion: boolean;
					finePointer: boolean;
				};
				if (!motion) return;
				const items = gsap.utils.toArray<HTMLElement>("[data-reel]", root);
				const nums = items
					.map((el) => el.querySelector<HTMLElement>("[data-reel-num]"))
					.filter((n): n is HTMLElement => n !== null);
				if (!nums.length) return;

				gsap.set(nums, { yPercent: -260, filter: "blur(2px)" });
				ScrollTrigger.batch(items, {
					start: "clamp(top 85%)",
					onEnter: (batch) =>
						gsap.to(
							batch.map((el) => el.querySelector("[data-reel-num]")),
							{
								yPercent: 0,
								filter: "blur(0px)",
								duration: 0.9,
								stagger: 0.14,
								ease: EASE.expo,
								delay: 0.2,
							},
						),
				});

				if (!finePointer) return;
				const cleanups = items.map((item) => {
					const num = item.querySelector<HTMLElement>("[data-reel-num]");
					if (!num) return () => {};
					let spin: gsap.core.Timeline | null = null;
					const onEnter = () => {
						if (spin?.isActive()) return;
						spin = gsap
							.timeline()
							.to(num, {
								yPercent: 160,
								filter: "blur(3px)",
								duration: 0.14,
								ease: "power2.in",
							})
							.set(num, { yPercent: -160 })
							.to(num, {
								yPercent: 160,
								duration: 0.12,
								ease: "none",
							})
							.set(num, { yPercent: -160 })
							.to(num, {
								yPercent: 0,
								filter: "blur(0px)",
								duration: 0.6,
								ease: "back.out(1.8)",
							});
					};
					item.addEventListener("pointerenter", onEnter);
					return () => item.removeEventListener("pointerenter", onEnter);
				});
				return () => {
					for (const fn of cleanups) fn();
				};
			});

			return () => mm.revert();
		},
		{ scope },
	);
}

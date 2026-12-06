import type { RefObject } from "react";
import {
	DURATION,
	EASE,
	gsap,
	MEDIA,
	type MotionConditions,
	revealDistance,
	ScrollTrigger,
	SplitText,
	useGSAP,
} from "./motion";

/**
 * Attribute-driven scroll choreography (ported from the Nexora redesign).
 * Markup opts in with data attributes; everything is created inside one
 * gsap.matchMedia context, so it is reverted on unmount and on breakpoint
 * changes, and skipped for reduced motion (content stays as authored).
 *
 * Nothing is hidden before hydration: elements are only set to their start
 * state by script, so without JavaScript the page reads normally.
 *
 *  data-reveal="label"    kicker; slides in from the left
 *  data-reveal="heading"  display heading; words rise out of a mask
 *  data-reveal="up"       single fade + rise
 *  data-reveal="line"     hairline draws left → right
 *  data-reveal="wipe"     panel opens from the bottom up
 *  data-reveal-item       batched with siblings entering together, staggered
 *  data-reveal-item="pop" same, but pops up from a smaller scale (game circles)
 *  data-parallax="n"      scrubbed vertical drift of ±n px (desktop only)
 *  data-shine             a [class~=btn-shine] inside gets one gold sheen on entry
 */
export function useScrollReveal(
	scope: RefObject<HTMLElement | null>,
	/** Rebuild when these change (the root layout passes the pathname). */
	dependencies: unknown[] = [],
) {
	useGSAP(
		() => {
			const root = scope.current;
			if (!root) return;

			const mm = gsap.matchMedia();
			mm.add(MEDIA, (ctx) => {
				const { motion, desktop, mobile } = ctx.conditions as MotionConditions;
				if (!motion) return;
				const q = (sel: string) => gsap.utils.toArray<HTMLElement>(sel, root);
				const distance = revealDistance(mobile);
				const splits: SplitText[] = [];
				// Scroll-triggered reveals, kept for the safety net below.
				const tweens: gsap.core.Tween[] = [];
				// Play once, keep the trigger alive (see Nexora notes: `once: true`
				// triggers can crash ScrollTrigger during a breakpoint rebuild).
				// clamp(): a start the page can't scroll to (an element near its end)
				// fires at the bottom instead of never.
				const onEnter = (trigger: Element, start = "top 85%") => ({
					trigger,
					start: `clamp(${start})`,
					toggleActions: "play none none none",
				});

				for (const el of q('[data-reveal="label"]')) {
					tweens.push(
						gsap.from(el, {
							autoAlpha: 0,
							x: -14,
							duration: 0.7,
							ease: EASE.out,
							scrollTrigger: onEnter(el, "top 90%"),
						}),
					);
				}

				for (const el of q('[data-reveal="heading"]')) {
					const split = SplitText.create(el, { type: "words", mask: "words" });
					splits.push(split);
					tweens.push(
						gsap.from(split.words, {
							yPercent: 110,
							duration: DURATION.heading,
							stagger: 0.06,
							ease: EASE.expo,
							scrollTrigger: onEnter(el),
							// Hand the DOM back to React once the words have landed.
							onComplete: () => split.revert(),
						}),
					);
				}

				for (const el of q('[data-reveal="up"]')) {
					tweens.push(
						gsap.from(el, {
							autoAlpha: 0,
							y: distance,
							duration: DURATION.reveal,
							ease: EASE.out,
							scrollTrigger: onEnter(el, "top 90%"),
						}),
					);
				}

				for (const el of q('[data-reveal="wipe"]')) {
					tweens.push(
						gsap.fromTo(
							el,
							{ clipPath: "inset(100% 0% 0% 0% round 1rem)" },
							{
								clipPath: "inset(0% 0% 0% 0% round 1rem)",
								duration: DURATION.wipe,
								ease: EASE.expo,
								clearProps: "clipPath",
								scrollTrigger: onEnter(el, "top 88%"),
							},
						),
					);
				}

				const lines = q('[data-reveal="line"]');
				if (lines.length) {
					gsap.set(lines, { scaleX: 0, transformOrigin: "0% 50%" });
					ScrollTrigger.batch(lines, {
						start: "clamp(top 95%)",
						onEnter: (batch) =>
							gsap.to(batch, {
								scaleX: 1,
								duration: DURATION.heading,
								stagger: 0.1,
								ease: EASE.expo,
							}),
					});
				}

				const items = q("[data-reveal-item]:not([data-reveal-item='pop'])");
				if (items.length) {
					gsap.set(items, { autoAlpha: 0, y: distance });
					ScrollTrigger.batch(items, {
						start: "clamp(top 90%)",
						onEnter: (batch) =>
							gsap.to(batch, {
								autoAlpha: 1,
								y: 0,
								duration: DURATION.reveal,
								stagger: 0.12,
								ease: EASE.out,
								overwrite: true,
							}),
					});
				}

				const pops = q("[data-reveal-item='pop']");
				if (pops.length) {
					gsap.set(pops, { autoAlpha: 0, y: 14, scale: 0.86 });
					ScrollTrigger.batch(pops, {
						start: "clamp(top 92%)",
						onEnter: (batch) =>
							gsap.to(batch, {
								autoAlpha: 1,
								y: 0,
								scale: 1,
								duration: 0.8,
								stagger: 0.06,
								ease: "back.out(1.6)",
								overwrite: true,
								clearProps: "transform",
							}),
					});
				}

				for (const el of q("[data-shine]")) {
					ScrollTrigger.create({
						...onEnter(el, "top 80%"),
						onEnter: () => {
							// Let the panel settle before the sheen passes.
							gsap.delayedCall(0.7, () => el.classList.add("is-shining"));
						},
					});
				}

				// Safety net: nothing on screen stays hidden. If a trigger misses (a
				// layout change after it measured, a rebuild while scrolled down),
				// reveal what is in view once scrolling stops, after each re-measure,
				// and shortly after this build.
				const onScreen = (el: Element) => {
					const r = el.getBoundingClientRect();
					return r.bottom > 0 && r.top < window.innerHeight;
				};
				const waiting = (els: HTMLElement[], prop: string) =>
					els.filter(
						(el) =>
							Number(gsap.getProperty(el, prop)) === 0 &&
							!gsap.isTweening(el) &&
							onScreen(el),
					);
				const rescue = () => {
					for (const t of tweens) {
						const el = t.scrollTrigger?.trigger;
						if (el && t.progress() === 0 && !t.isActive() && onScreen(el))
							t.play();
					}
					const hidden = waiting([...items, ...pops], "autoAlpha");
					if (hidden.length) {
						gsap.to(hidden, {
							autoAlpha: 1,
							y: 0,
							scale: 1,
							duration: DURATION.reveal,
							stagger: 0.08,
							ease: EASE.out,
							overwrite: true,
							clearProps: "transform",
						});
					}
					const flat = waiting(lines, "scaleX");
					if (flat.length) {
						gsap.to(flat, {
							scaleX: 1,
							duration: DURATION.heading,
							ease: EASE.expo,
						});
					}
				};
				ScrollTrigger.addEventListener("scrollEnd", rescue);
				ScrollTrigger.addEventListener("refresh", rescue);
				const settle = gsap.delayedCall(1.5, rescue);
				// Re-measure when the page height changes without a window resize
				// (fonts, images, CMS content, the live wins banner).
				let measure = 0;
				const resize = new ResizeObserver(() => {
					window.clearTimeout(measure);
					measure = window.setTimeout(() => ScrollTrigger.refresh(), 200);
				});
				resize.observe(document.body);

				if (desktop) {
					for (const el of q("[data-parallax]")) {
						const amount = Number(el.dataset.parallax || 24);
						gsap.fromTo(
							el,
							{ y: amount },
							{
								y: -amount,
								ease: "none",
								scrollTrigger: {
									trigger: el.parentElement ?? el,
									start: "top bottom",
									end: "bottom top",
									scrub: 0.6,
								},
							},
						);
					}
				}

				return () => {
					ScrollTrigger.removeEventListener("scrollEnd", rescue);
					ScrollTrigger.removeEventListener("refresh", rescue);
					settle.kill();
					resize.disconnect();
					window.clearTimeout(measure);
					for (const s of splits) s.revert();
					for (const el of q("[data-shine]")) el.classList.remove("is-shining");
				};
			});

			return () => mm.revert();
		},
		{ scope, dependencies, revertOnUpdate: true },
	);
}

import { useRouter } from "@tanstack/react-router";
import Lenis from "lenis";
import { useEffect } from "react";
import { gsap, MEDIA, ScrollTrigger } from "#/lib/motion/motion";

/**
 * Lenis smooth scrolling driven by GSAP's ticker, so ScrollTrigger and the
 * scroll position never drift (pattern from the Nexora redesign). Touch
 * devices keep native scrolling (Lenis default), and it is off entirely for
 * anyone who prefers reduced motion. Mounted only on the website pages, not
 * the chat, whose thread scrolls inside its own container.
 */
export function SmoothScroll() {
	const router = useRouter();

	useEffect(() => {
		const reduce = window.matchMedia(MEDIA.reduce);
		let lenis: Lenis | null = null;
		const tick = (time: number) => lenis?.raf(time * 1000);

		const start = () => {
			if (lenis || reduce.matches) return;
			lenis = new Lenis({ lerp: 0.11, anchors: true, autoRaf: false });
			lenis.on("scroll", ScrollTrigger.update);
			gsap.ticker.add(tick);
			gsap.ticker.lagSmoothing(0);
		};
		const stop = () => {
			if (!lenis) return;
			gsap.ticker.remove(tick);
			gsap.ticker.lagSmoothing(500, 33);
			lenis.destroy();
			lenis = null;
		};
		const onPreference = () => (reduce.matches ? stop() : start());

		start();
		reduce.addEventListener("change", onPreference);
		// After a client-side navigation, start the new page at the top (or its
		// hash target) without easing, and re-measure every ScrollTrigger.
		const unsubscribe = router.subscribe(
			"onResolved",
			({ pathChanged, toLocation }) => {
				if (!pathChanged) return;
				requestAnimationFrame(() => {
					const target = toLocation.hash
						? document.getElementById(toLocation.hash)
						: null;
					lenis?.scrollTo(target ?? 0, { immediate: true, force: true });
					ScrollTrigger.refresh();
				});
			},
		);

		return () => {
			unsubscribe();
			reduce.removeEventListener("change", onPreference);
			stop();
		};
	}, [router]);

	return null;
}

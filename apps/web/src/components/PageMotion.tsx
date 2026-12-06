import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";
import { usePointerMotion } from "#/lib/motion/usePointerMotion";
import { useScrollReveal } from "#/lib/motion/useScrollReveal";

const MarkReady = createContext<() => void>(() => {});

/**
 * Runs the website's scroll reveals and mouse effects over every page: page
 * markup only opts in with `data-reveal…` / `data-magnetic` / `data-spotlight`
 * attributes. `display: contents`, so it adds no box to the layout.
 *
 * It builds only after the page has hydrated: route components are
 * lazy-loaded and hydrate after this layout, and touching their server HTML
 * earlier (styles, SplitText) breaks hydration. Each page calls
 * `usePageMotion()`, whose effect runs once the page is live; every call
 * (and every page leaving) rebuilds the animations over the current DOM.
 */
export function PageMotion({ children }: { children: ReactNode }) {
	const scope = useRef<HTMLDivElement>(null);
	const none = useRef<HTMLDivElement>(null);
	const [build, setBuild] = useState(0);
	const markReady = useCallback(() => setBuild((n) => n + 1), []);
	const active = build > 0 ? scope : none;
	useScrollReveal(active, [build]);
	usePointerMotion(active, [build]);
	return (
		<MarkReady.Provider value={markReady}>
			<div ref={scope} className="contents">
				{children}
			</div>
		</MarkReady.Provider>
	);
}

/** Call once in each website page so its `data-reveal…` markup is animated. */
export function usePageMotion() {
	const markReady = useContext(MarkReady);
	useEffect(() => {
		markReady();
		return markReady;
	}, [markReady]);
}

import { useEffect, useRef } from "react";

/** Close a popover on Escape or a pointer-down outside it. */
export function useOutsideClose<T extends HTMLElement = HTMLDivElement>(
	open: boolean,
	close: () => void,
) {
	const ref = useRef<T>(null);
	const closeRef = useRef(close);
	closeRef.current = close;
	useEffect(() => {
		if (!open) return;
		const onDown = (e: PointerEvent) => {
			if (ref.current && !ref.current.contains(e.target as Node)) {
				closeRef.current();
			}
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") closeRef.current();
		};
		document.addEventListener("pointerdown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("pointerdown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);
	return ref;
}

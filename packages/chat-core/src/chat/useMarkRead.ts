import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Message } from "../api/schemas";
import { nextReadMarker, type Side } from "./receipts";

export const MARK_READ_DEBOUNCE_MS = 400;

function subscribeVisibility(fn: () => void) {
	document.addEventListener("visibilitychange", fn);
	return () => document.removeEventListener("visibilitychange", fn);
}

/** `document.visibilityState === "visible"`, reactive; true during SSR. */
export function useDocumentVisible(): boolean {
	return useSyncExternalStore(
		subscribeVisibility,
		() => document.visibilityState === "visible",
		() => true,
	);
}

/**
 * Report the newest message from the other side as read while `active`
 * (tab visible and the thread scrolled to the bottom). Debounced; forward
 * only — never re-sends a marker at or before the stored or last-sent one.
 * A failed request is forgotten so the next change retries it.
 */
export function useMarkRead({
	conversationId,
	messages,
	isOurs,
	serverMarker,
	active,
	post,
	onMarked,
}: {
	conversationId: string;
	messages: readonly Message[];
	isOurs: Side;
	serverMarker: string | null;
	active: boolean;
	post: (messageId: string) => Promise<void>;
	onMarked?: (messageId: string) => void;
}) {
	const sent = useRef<{ conversationId: string; id: string } | null>(null);
	const cb = useRef({ post, onMarked, isOurs });
	cb.current = { post, onMarked, isOurs };

	useEffect(() => {
		if (!active) return;
		const sentId =
			sent.current?.conversationId === conversationId ? sent.current.id : null;
		const target = nextReadMarker(
			messages,
			cb.current.isOurs,
			serverMarker,
			sentId,
		);
		if (!target) return;
		const t = setTimeout(() => {
			sent.current = { conversationId, id: target };
			cb.current
				.post(target)
				.then(() => cb.current.onMarked?.(target))
				.catch(() => {
					if (sent.current?.id === target) sent.current = null;
				});
		}, MARK_READ_DEBOUNCE_MS);
		return () => clearTimeout(t);
	}, [active, conversationId, messages, serverMarker]);
}

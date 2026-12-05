import { useCallback, useEffect, useMemo, useState } from "react";
import type { TypingEvent } from "../api/schemas";
import {
	applyTypingEvent,
	clearTyping,
	nextExpiry,
	pruneTyping,
	type TypingMap,
	TypingSender,
	typingIn,
} from "./typing";

const EMPTY: TypingMap = {};

/** Incoming typing indicators with automatic 6 s expiry. */
export function useTypingIndicators() {
	const [map, setMap] = useState<TypingMap>(EMPTY);

	// Re-render exactly when the next entry expires.
	useEffect(() => {
		const at = nextExpiry(map);
		if (at === null) return;
		const t = setTimeout(
			() => setMap((m) => pruneTyping(m, Date.now())),
			Math.max(0, at - Date.now()) + 20,
		);
		return () => clearTimeout(t);
	}, [map]);

	const apply = useCallback(
		(ev: TypingEvent) => setMap((m) => applyTypingEvent(m, ev, Date.now())),
		[],
	);
	const clear = useCallback(
		(conversationId: string, userId: string) =>
			setMap((m) => clearTyping(m, conversationId, userId)),
		[],
	);
	const reset = useCallback(() => setMap(EMPTY), []);
	const inConversation = useCallback(
		(conversationId: string, selfId?: string) =>
			typingIn(map, conversationId, Date.now(), selfId),
		[map],
	);

	return { map, apply, clear, reset, inConversation };
}

/**
 * Outgoing typing frames for one composer. `send` is the socket's frame
 * sender; frames are dropped (not queued) while offline.
 */
export function useTypingSender(send: (isTyping: boolean) => void) {
	const sender = useMemo(() => new TypingSender(send), [send]);
	useEffect(() => () => sender.stop(), [sender]);
	return sender;
}

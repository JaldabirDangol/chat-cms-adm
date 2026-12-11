import type { Message } from "../api/schemas";

/**
 * Read markers and "Seen" (docs/api/agent-v1.md). Each conversation stores
 * the last message read by the customer and by the team; markers only move
 * forward. All functions take the thread's confirmed messages sorted
 * oldest → newest (`ThreadState.messages`).
 *
 * The loaded messages are always a contiguous run ending at the newest
 * message (initial page + catch-up + older pages), so a marker id that is not
 * in the list points at something older than everything loaded.
 */

export type Side = (m: Message) => boolean;

function indexOf(messages: readonly Message[], id: string | null): number {
	if (!id) return -1;
	for (let i = messages.length - 1; i >= 0; i--) {
		if (messages[i]?.id === id) return i;
	}
	return -1;
}

/** True when `candidate` is strictly newer than `marker` (null / unknown marker = older). */
export function isAfterMarker(
	messages: readonly Message[],
	candidate: string,
	marker: string | null,
): boolean {
	const c = indexOf(messages, candidate);
	if (c < 0) return false;
	return c > indexOf(messages, marker);
}

/** The newest marker of the two (forward-only merge of a server and a local marker). */
export function newerMarker(
	messages: readonly Message[],
	a: string | null,
	b: string | null,
): string | null {
	if (!a) return b;
	if (!b) return a;
	return indexOf(messages, b) > indexOf(messages, a) ? b : a;
}

/** Newest confirmed message from the other side, or null. */
export function newestFromOtherSide(
	messages: readonly Message[],
	isOurs: Side,
): Message | null {
	for (let i = messages.length - 1; i >= 0; i--) {
		const m = messages[i];
		if (m && !isOurs(m)) return m;
	}
	return null;
}

/**
 * Which message to report as read, or null when nothing new: the newest
 * message from the other side, if it is past both the stored marker and the
 * last one we already sent (forward only, never re-sent).
 */
export function nextReadMarker(
	messages: readonly Message[],
	isOurs: Side,
	serverMarker: string | null,
	sentMarker: string | null,
): string | null {
	const newest = newestFromOtherSide(messages, isOurs);
	if (!newest) return null;
	const marker = newerMarker(messages, serverMarker, sentMarker);
	return isAfterMarker(messages, newest.id, marker) ? newest.id : null;
}

/**
 * The message that gets the "Seen" marker: our newest message at or before
 * the other side's read marker — but only while nothing from the other side
 * follows it (once they reply, "Seen" is implied and the marker would be
 * noise). Null when there is nothing to show.
 */
export function seenMessageId(
	messages: readonly Message[],
	isOurs: Side,
	otherSideReadId: string | null,
): string | null {
	const marker = indexOf(messages, otherSideReadId);
	if (marker < 0) return null;
	for (let i = marker; i >= 0; i--) {
		const m = messages[i];
		if (!m || !isOurs(m)) continue;
		for (let j = i + 1; j < messages.length; j++) {
			const later = messages[j];
			if (later && !isOurs(later)) return null;
		}
		return m.id;
	}
	return null;
}

/**
 * How many loaded messages from the other side are past our read marker (the app icon count).
 * A marker that isn't loaded is older than everything loaded, so all of it counts.
 */
export function unreadFromOtherSide(
	messages: readonly Message[],
	isOurs: Side,
	ourReadId: string | null,
): number {
	let count = 0;
	for (let i = indexOf(messages, ourReadId) + 1; i < messages.length; i++) {
		const m = messages[i];
		if (m && !isOurs(m)) count++;
	}
	return count;
}

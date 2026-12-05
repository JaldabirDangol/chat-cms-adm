import type { TypingEvent } from "../api/schemas";

/**
 * Typing indicators (docs/api/agent-v1.md). Ephemeral — never stored or replayed.
 *
 * Sender: `isTyping:true` at most every 3 s while the composer has text and
 * keystrokes continue; `false` on send, clear, blur, or 4 s idle.
 * Receiver: hide the indicator 6 s after the last refresh.
 */
export const TYPING_RESEND_MS = 3000;
export const TYPING_IDLE_MS = 4000;
export const TYPING_EXPIRE_MS = 6000;

type Clock = {
	now: () => number;
	setTimeout: (fn: () => void, ms: number) => unknown;
	clearTimeout: (handle: unknown) => void;
};

const realClock: Clock = {
	now: () => Date.now(),
	setTimeout: (fn, ms) => setTimeout(fn, ms),
	clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

/** Throttles outgoing typing frames for one composer. */
export class TypingSender {
	private active = false;
	private lastSent = 0;
	private idle: unknown = null;

	constructor(
		private readonly send: (isTyping: boolean) => void,
		private readonly clock: Clock = realClock,
	) {}

	/** Call on every keystroke / change with whether the draft has text. */
	input(hasText: boolean) {
		if (!hasText) {
			this.stop();
			return;
		}
		const now = this.clock.now();
		if (!this.active || now - this.lastSent >= TYPING_RESEND_MS) {
			this.active = true;
			this.lastSent = now;
			this.send(true);
		}
		this.clock.clearTimeout(this.idle);
		this.idle = this.clock.setTimeout(() => this.stop(), TYPING_IDLE_MS);
	}

	/** Send, clear, blur, idle or unmount. Sends `false` only if `true` went out. */
	stop() {
		this.clock.clearTimeout(this.idle);
		this.idle = null;
		if (!this.active) return;
		this.active = false;
		this.send(false);
	}
}

export type TypingEntry = {
	conversationId: string;
	userId: string;
	name: string;
	role: "customer" | "agent";
	expiresAt: number;
};

/** Who is typing where, keyed by `${conversationId}:${userId}`. */
export type TypingMap = Readonly<Record<string, TypingEntry>>;

const keyOf = (conversationId: string, userId: string) =>
	`${conversationId}:${userId}`;

export function applyTypingEvent(
	map: TypingMap,
	ev: Pick<TypingEvent, "conversationId" | "user" | "isTyping">,
	now: number,
): TypingMap {
	const key = keyOf(ev.conversationId, ev.user.id);
	if (!ev.isTyping) return clearTyping(map, ev.conversationId, ev.user.id);
	return {
		...map,
		[key]: {
			conversationId: ev.conversationId,
			userId: ev.user.id,
			name: ev.user.name,
			role: ev.user.role,
			expiresAt: now + TYPING_EXPIRE_MS,
		},
	};
}

/** A message from someone ends their typing indicator. */
export function clearTyping(
	map: TypingMap,
	conversationId: string,
	userId: string,
): TypingMap {
	const key = keyOf(conversationId, userId);
	if (!(key in map)) return map;
	const { [key]: _, ...rest } = map;
	return rest;
}

/** Drop expired entries; returns the same object when nothing expired. */
export function pruneTyping(map: TypingMap, now: number): TypingMap {
	let changed = false;
	const next: Record<string, TypingEntry> = {};
	for (const [k, v] of Object.entries(map)) {
		if (v.expiresAt > now) next[k] = v;
		else changed = true;
	}
	return changed ? next : map;
}

/** Live typists in one conversation, oldest first, excluding `selfId`. */
export function typingIn(
	map: TypingMap,
	conversationId: string,
	now: number,
	selfId?: string,
): TypingEntry[] {
	return Object.values(map)
		.filter(
			(e) =>
				e.conversationId === conversationId &&
				e.userId !== selfId &&
				e.expiresAt > now,
		)
		.sort((a, b) => a.expiresAt - b.expiresAt);
}

/** Earliest expiry, to schedule the next prune. */
export function nextExpiry(map: TypingMap): number | null {
	let min: number | null = null;
	for (const e of Object.values(map)) {
		if (min === null || e.expiresAt < min) min = e.expiresAt;
	}
	return min;
}

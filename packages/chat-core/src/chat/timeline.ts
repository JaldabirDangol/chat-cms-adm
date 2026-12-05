import type { Message } from "../api/schemas";
import type { ThreadMessage } from "./outbox";

/** Consecutive messages from one sender within this window form one group. */
export const GROUP_WINDOW_MS = 5 * 60 * 1000;

export type TimelineItem =
	| { type: "day"; key: string; date: Date }
	| {
			type: "group";
			key: string;
			senderId: string;
			/** On "our" side of the thread (right-aligned). */
			mine: boolean;
			messages: ThreadMessage[];
	  };

/** Local calendar day, e.g. "2026-12-05". */
export function dayKey(d: Date): string {
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * Turn a flat, ordered message list into day separators and sender groups.
 * A new group starts on a sender change, a new day, a gap > 5 minutes, or
 * where confirmed messages end and unsent (outbox) ones begin — so the
 * confirmed group keeps its timestamp.
 *
 * `ours` is the viewer's user id (customer: only my messages are mine) or a
 * predicate (agents: every agent's message is on "our" side).
 */
export function buildTimeline(
	messages: readonly ThreadMessage[],
	ours: string | ((m: Message) => boolean),
): TimelineItem[] {
	const isOurs =
		typeof ours === "string" ? (m: Message) => m.sender.id === ours : ours;
	const items: TimelineItem[] = [];
	let currentDay: string | null = null;
	let group: Extract<TimelineItem, { type: "group" }> | null = null;
	let lastTime = 0;
	let lastLocal = false;

	for (const m of messages) {
		const date = new Date(m.createdAt);
		const t = date.getTime();
		const day = dayKey(date);
		if (day !== currentDay) {
			currentDay = day;
			items.push({ type: "day", key: `day:${day}`, date });
			group = null;
		}
		const local = Boolean(m.local);
		if (
			!group ||
			group.senderId !== m.sender.id ||
			t - lastTime > GROUP_WINDOW_MS ||
			local !== lastLocal
		) {
			group = {
				type: "group",
				key: `group:${m.id}`,
				senderId: m.sender.id,
				mine: isOurs(m),
				messages: [],
			};
			items.push(group);
		}
		group.messages.push(m);
		lastTime = t;
		lastLocal = local;
	}
	return items;
}

/** "Today", "Yesterday", or a medium date ("Dec 3, 2026"). */
export function dayLabel(date: Date, now: Date, locale?: string): string {
	const today = dayKey(now);
	const yesterday = new Date(now);
	yesterday.setDate(now.getDate() - 1);
	const key = dayKey(date);
	if (key === today) return "Today";
	if (key === dayKey(yesterday)) return "Yesterday";
	return new Intl.DateTimeFormat(locale, {
		dateStyle: "medium",
	}).format(date);
}

export function timeLabel(date: Date, locale?: string): string {
	return new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(date);
}

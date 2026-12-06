/**
 * The thread as a flat list of rows for a virtualized list (Legend List recycles rows,
 * so day separators, sender labels, bubbles and group footers are each their own row).
 * Grouping, day labels and "Seen" come from chat-core, the same code as the web thread
 * (packages/chat-ui/src/MessageList.tsx).
 */
import type { Message } from "@lqz/chat-core/api/schemas";
import type { ThreadMessage } from "@lqz/chat-core/chat/outbox";
import {
	buildTimeline,
	dayLabel,
	timeLabel,
} from "@lqz/chat-core/chat/timeline";
import { shouldAnimateMessage } from "../motion/presets";

export type BubblePosition = "single" | "first" | "middle" | "last";

export type ThreadRow =
	| { type: "day"; key: string; label: string }
	| { type: "label"; key: string; text: string; mine: boolean }
	| {
			type: "message";
			key: string;
			message: ThreadMessage;
			mine: boolean;
			position: BubblePosition;
			/** Avatar beside this bubble (the other side's last bubble of a group). */
			avatar: boolean;
			/** "Seen" under this bubble (when it isn't the group's last). */
			seen: boolean;
			/** Arrived after the thread opened, or not sent yet: play the entrance. */
			animate: boolean;
	  }
	| {
			type: "footer";
			key: string;
			mine: boolean;
			time: string;
			seen: boolean;
	  };

export type RowOptions = {
	isOurs: (m: Message) => boolean;
	/** Our message the other side has read. */
	seenId?: string | null;
	/** Small label above a group (e.g. the sender's name for agents), or null. */
	groupLabel?: (m: Message, mine: boolean) => string | null;
	/** When the thread opened (ms); older messages don't animate. */
	openedAt: number;
	now?: Date;
	locale?: string;
};

function position(i: number, n: number): BubblePosition {
	if (n === 1) return "single";
	if (i === 0) return "first";
	return i === n - 1 ? "last" : "middle";
}

/** Stable across send → confirm (keyed by clientId), so a bubble never re-mounts. */
export function messageKey(m: ThreadMessage): string {
	return `msg:${m.clientId ?? m.id}`;
}

export function threadRows(
	messages: readonly ThreadMessage[],
	opts: RowOptions,
): ThreadRow[] {
	const now = opts.now ?? new Date();
	const seenId = opts.seenId ?? null;
	const rows: ThreadRow[] = [];
	for (const item of buildTimeline(messages, opts.isOurs)) {
		if (item.type === "day") {
			rows.push({
				type: "day",
				key: item.key,
				label: dayLabel(item.date, now, opts.locale),
			});
			continue;
		}
		const { mine, messages: group } = item;
		const first = group[0];
		const last = group[group.length - 1];
		if (!first || !last) continue;
		const label = opts.groupLabel?.(first, mine);
		if (label) {
			rows.push({ type: "label", key: `${item.key}:label`, text: label, mine });
		}
		group.forEach((m, i) => {
			rows.push({
				type: "message",
				key: messageKey(m),
				message: m,
				mine,
				position: position(i, group.length),
				avatar: !mine && i === group.length - 1,
				seen: !m.local && m.id === seenId && m.id !== last.id,
				animate: shouldAnimateMessage(m, opts.openedAt),
			});
		});
		if (!last.local) {
			rows.push({
				type: "footer",
				key: `${item.key}:footer`,
				mine,
				time: timeLabel(new Date(last.createdAt), opts.locale),
				seen: last.id === seenId,
			});
		}
	}
	return rows;
}

/** "Ann is typing", "Ann and Sam are typing", "3 people are typing" (same as web). */
export function typingLabel(names: readonly string[]): string {
	if (names.length === 0) return "";
	if (names.length === 1) return `${names[0]} is typing`;
	if (names.length === 2) return `${names[0]} and ${names[1]} are typing`;
	return `${names.length} people are typing`;
}

/** Text under an unsent bubble, or null. */
export function localStatusText(m: ThreadMessage): string | null {
	if (!m.local) return null;
	if (m.local.status === "pending") {
		return m.local.attempts > 0 ? "Not delivered yet — retrying…" : "Sending…";
	}
	return m.local.error ? `Not sent — ${m.local.error}` : "Not sent";
}

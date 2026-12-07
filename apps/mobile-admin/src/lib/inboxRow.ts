/**
 * Inbox rows and their swipe actions (docs/phases/09-mobile-plan.md §7b, §8.3b), pure so
 * the rules are tested with bun. Rows show the same facts as the web inbox's
 * ConversationList: nickname or name, preview with "You:" / agent prefix, time, unread
 * count, online dot, SCAM badge, assignee.
 */
import type {
	Conversation,
	InboxCounts,
	InboxView,
} from "@lqz/chat-core/api/schemas";
import { previewPrefix, relativeTime } from "@lqz/chat-core/chat/inbox";
import { messageSummary, previewText } from "@lqz/chat-core/chat/unread";

export type RowView = {
	title: string;
	/** The Google name under a nickname, else null. */
	subtitle: string | null;
	preview: string;
	time: string;
	unread: number;
	scam: boolean;
	/** "You", an agent's first name, or null when unassigned. */
	assignee: string | null;
	/** Screen reader label for the whole row. */
	label: string;
};

export function rowView(
	c: Conversation,
	myId: string,
	now: Date,
	opts: { online?: boolean; typing?: boolean } = {},
): RowView {
	const last = c.lastMessage;
	const preview = opts.typing
		? "typing…"
		: last
			? `${previewPrefix(last, myId)}${previewText(messageSummary(last), 90)}`
			: "";
	const a = c.assignedAgent;
	const assignee = a
		? a.id === myId
			? "You"
			: (a.name.split(/\s+/)[0] ?? a.name)
		: null;
	const title = c.customer.nickname ?? c.customer.name;
	const time = relativeTime(c.lastMessageAt, now);
	const parts = [
		title,
		c.customer.scamAlert ? "flagged as scammer" : null,
		opts.online ? "online" : null,
		c.unreadCount > 0
			? `${c.unreadCount} unread ${c.unreadCount === 1 ? "message" : "messages"}`
			: null,
		preview || null,
		assignee
			? `assigned to ${assignee === "You" ? "you" : assignee}`
			: "unassigned",
	];
	return {
		title,
		subtitle: c.customer.nickname ? c.customer.name : null,
		preview,
		time,
		unread: c.unreadCount,
		scam: c.customer.scamAlert,
		assignee,
		label: parts.filter(Boolean).join(", "),
	};
}

export type SwipeKind = "assign" | "markRead";

/**
 * Which swipe actions a row offers: swipe right = "Assign to me" (when it isn't already
 * mine), swipe left = "Mark read" (when the team has unread customer messages and we
 * know the newest message id to move the read marker to).
 */
export function swipeActions(
	c: Conversation,
	myId: string,
): Record<SwipeKind, boolean> {
	return {
		assign: c.assignedAgent?.id !== myId,
		markRead: c.unreadCount > 0 && c.lastMessage !== null,
	};
}

/** The message id "Mark read" moves the agents' read marker to (the newest one). */
export function markReadTarget(c: Conversation): string | null {
	return c.unreadCount > 0 ? (c.lastMessage?.id ?? null) : null;
}

/** The row after "Mark read", before the server's `conversation.updated` confirms it. */
export function markedRead(c: Conversation): Conversation {
	const id = markReadTarget(c);
	return id ? { ...c, unreadCount: 0, agentLastReadMessageId: id } : c;
}

/** A swipe of `distance` px (positive = right) past `threshold` commits that side's action. */
export function swipeOutcome(
	distance: number,
	threshold: number,
	allowed: Record<SwipeKind, boolean>,
): SwipeKind | null {
	if (distance >= threshold && allowed.assign) return "assign";
	if (distance <= -threshold && allowed.markRead) return "markRead";
	return null;
}

export const VIEW_LABELS: Record<InboxView, string> = {
	all: "All",
	unread: "Unread",
	unassigned: "Unassigned",
	mine: "Mine",
};

/** Count shown on a view tab: nothing for 0, "99+" above 99. */
export function countLabel(
	counts: InboxCounts | undefined,
	view: InboxView,
): string | null {
	const n = counts?.[view];
	if (!n) return null;
	return n > 99 ? "99+" : String(n);
}

/** Empty-list text per view (and for a search). */
export function emptyText(view: InboxView, q: string): string {
	if (q.trim()) return "No conversations match this search.";
	switch (view) {
		case "unread":
			return "No unread conversations.";
		case "unassigned":
			return "Every conversation is assigned.";
		case "mine":
			return "No conversations are assigned to you.";
		default:
			return "No conversations yet.";
	}
}

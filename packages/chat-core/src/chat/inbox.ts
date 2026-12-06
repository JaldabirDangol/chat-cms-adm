import type {
	Conversation,
	ConversationPage,
	InboxView,
	Message,
} from "../api/schemas";
import { compareMessages } from "./messages";

/**
 * Agent inbox list logic (docs/api/agent-v1.md): ordering, view membership,
 * and keeping cursor-paginated lists correct as realtime updates arrive.
 */

export type InboxPages = {
	pages: ConversationPage[];
	pageParams: unknown[];
};

function time(s: string | null): number | null {
	if (!s) return null;
	const t = Date.parse(s);
	return Number.isNaN(t) ? null : t;
}

/** Server order: `last_message_at desc nulls last, id desc`. Negative = `a` first. */
export function compareConversations(a: Conversation, b: Conversation): number {
	const ta = time(a.lastMessageAt);
	const tb = time(b.lastMessageAt);
	if (ta !== tb) {
		if (ta === null) return 1;
		if (tb === null) return -1;
		return tb - ta;
	}
	return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * Whether a conversation belongs in a view (mirrors the server filter). Every
 * view covers open and closed conversations; `unread` = the team has unread
 * customer messages.
 */
export function matchesView(
	c: Conversation,
	view: InboxView,
	myId: string,
): boolean {
	// Conversations without any message are excluded from every list.
	if (!c.lastMessageAt && !c.lastMessage) return false;
	switch (view) {
		case "all":
			return true;
		case "unread":
			return c.unreadCount > 0;
		case "unassigned":
			return c.assignedAgent === null;
		case "mine":
			return c.assignedAgent?.id === myId;
	}
}

/** Case-insensitive "contains" on customer name, email or nickname, like the server. */
export function matchesQuery(c: Conversation, q: string): boolean {
	const needle = q.trim().toLowerCase();
	if (!needle) return true;
	return (
		c.customer.name.toLowerCase().includes(needle) ||
		c.customer.email.toLowerCase().includes(needle) ||
		(c.customer.nickname?.toLowerCase().includes(needle) ?? false)
	);
}

/** Every conversation loaded so far, deduped by id (first occurrence wins). */
export function flattenPages(data: InboxPages | undefined): Conversation[] {
	if (!data) return [];
	const seen = new Set<string>();
	const out: Conversation[] = [];
	for (const page of data.pages) {
		for (const c of page.conversations) {
			if (seen.has(c.id)) continue;
			seen.add(c.id);
			out.push(c);
		}
	}
	return out;
}

export function findConversation(
	data: InboxPages | undefined,
	id: string,
): Conversation | undefined {
	for (const page of data?.pages ?? []) {
		const c = page.conversations.find((x) => x.id === id);
		if (c) return c;
	}
	return undefined;
}

/**
 * Put a changed conversation where it belongs in a cursor-paginated list.
 *
 * It is removed from wherever it was, then — if it still belongs in the view
 * — inserted into the first page whose last item sorts after it. Each page's
 * `nextCursor` points past its own last item, which never moves, so later
 * page fetches stay gap-free. If it sorts after everything loaded and more
 * pages exist, it is left for those pages to bring in. Returns the same
 * object when nothing changed.
 */
/** Drop conversation `id` from every page (its customer deleted their account). */
export function removeConversation(data: InboxPages, id: string): InboxPages {
	if (!data.pages.some((p) => p.conversations.some((c) => c.id === id)))
		return data;
	return {
		...data,
		pages: data.pages.map((p) => ({
			...p,
			conversations: p.conversations.filter((c) => c.id !== id),
		})),
	};
}

export function upsertConversation(
	data: InboxPages,
	conv: Conversation,
	belongs: boolean,
): InboxPages {
	let removed = false;
	const pages = data.pages.map((p) => {
		if (!p.conversations.some((c) => c.id === conv.id)) return p;
		removed = true;
		return {
			...p,
			conversations: p.conversations.filter((c) => c.id !== conv.id),
		};
	});
	if (!belongs) return removed ? { ...data, pages } : data;

	for (let i = 0; i < pages.length; i++) {
		const page = pages[i];
		if (!page) continue;
		const list = page.conversations;
		const last = list[list.length - 1];
		const isLastPage = i === pages.length - 1;
		const fitsHere =
			(last !== undefined && compareConversations(conv, last) < 0) ||
			(isLastPage && page.nextCursor === null);
		if (!fitsHere) continue;
		let at = list.findIndex((c) => compareConversations(conv, c) < 0);
		if (at < 0) at = list.length;
		pages[i] = {
			...page,
			conversations: [...list.slice(0, at), conv, ...list.slice(at)],
		};
		return { ...data, pages };
	}
	return removed ? { ...data, pages } : data;
}

/** True when `m` is newer than the conversation's current preview message. */
export function isNewerThanPreview(c: Conversation, m: Message): boolean {
	return !c.lastMessage || compareMessages(c.lastMessage, m) < 0;
}

/**
 * Apply a live `message.created` to a conversation before the authoritative
 * `conversation.updated` arrives: preview, time and (for customer messages,
 * seen from the team side) the unread count. A message already reflected in
 * the preview changes nothing, so the event and the update can arrive in
 * either order without double counting.
 */
export function withMessage(c: Conversation, m: Message): Conversation {
	if (m.conversationId !== c.id || !isNewerThanPreview(c, m)) return c;
	return {
		...c,
		lastMessage: m,
		lastMessageAt: m.createdAt,
		unreadCount:
			m.sender.role === "customer" ? c.unreadCount + 1 : c.unreadCount,
	};
}

/** Append a fetched page, keeping the cursor chain. */
export function appendPage(
	data: InboxPages | undefined,
	page: ConversationPage,
	cursor: string | null,
): InboxPages {
	if (!data) return { pages: [page], pageParams: [cursor] };
	return {
		pages: [...data.pages, page],
		pageParams: [...data.pageParams, cursor],
	};
}

/** Who wrote the preview, from the team's point of view. */
export function previewPrefix(m: Message, myId: string): string {
	if (m.sender.role === "customer") return "";
	if (m.sender.id === myId) return "You: ";
	return `${m.sender.name.split(/\s+/)[0] ?? m.sender.name}: `;
}

/** Compact relative time for list rows: "now", "4m", "3h", "2d", "Dec 3". */
/** "Used just now" / "Used 5m ago" / "Used 3 Dec" (signed-in devices list). */
export function lastUsedLabel(iso: string, now: Date): string {
	const rel = relativeTime(iso, now);
	if (rel === "now") return "Used just now";
	return /^\d+[mhd]$/.test(rel) ? `Used ${rel} ago` : `Used ${rel}`;
}

export function relativeTime(iso: string | null, now: Date): string {
	const t = time(iso);
	if (t === null) return "";
	const diff = Math.max(0, now.getTime() - t);
	const min = Math.floor(diff / 60_000);
	if (min < 1) return "now";
	if (min < 60) return `${min}m`;
	const h = Math.floor(min / 60);
	if (h < 24) return `${h}h`;
	const d = Math.floor(h / 24);
	if (d < 7) return `${d}d`;
	const date = new Date(t);
	return new Intl.DateTimeFormat(undefined, {
		month: "short",
		day: "numeric",
		...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
	}).format(date);
}

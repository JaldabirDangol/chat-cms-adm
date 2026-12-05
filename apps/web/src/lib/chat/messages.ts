import type { Message, MessagePage } from "#/lib/api/schemas";

/**
 * Confirmed (server-acknowledged) messages for the thread, kept sorted
 * oldest → newest and unique by `id`. Pending sends live in the outbox, not here.
 */
export type ThreadState = {
	messages: Message[];
	/** More history exists before the oldest loaded message. */
	hasMore: boolean;
};

export const emptyThread: ThreadState = { messages: [], hasMore: false };

function time(m: Message): number {
	const t = Date.parse(m.createdAt);
	return Number.isNaN(t) ? 0 : t;
}

/** Server ordering key: (createdAt, id). */
export function compareMessages(a: Message, b: Message): number {
	return time(a) - time(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * Merge messages into a sorted list, deduping by `id` (incoming wins, so a
 * re-delivered message can never appear twice). Returns the same array when
 * nothing changed so React Query can skip re-renders.
 */
export function mergeMessages(
	existing: readonly Message[],
	incoming: readonly Message[],
): Message[] {
	if (incoming.length === 0) return existing as Message[];
	const byId = new Map<string, Message>();
	for (const m of existing) byId.set(m.id, m);
	let changed = false;
	for (const m of incoming) {
		const prev = byId.get(m.id);
		if (!prev || prev.body !== m.body || prev.createdAt !== m.createdAt) {
			changed = true;
		}
		byId.set(m.id, m);
	}
	if (!changed) return existing as Message[];
	return [...byId.values()].sort(compareMessages);
}

/** Add live or catch-up messages (newer side). */
export function applyMessages(
	state: ThreadState,
	incoming: readonly Message[],
): ThreadState {
	const messages = mergeMessages(state.messages, incoming);
	return messages === state.messages ? state : { ...state, messages };
}

/** Add an older page fetched with `before`; its `hasMore` describes older history. */
export function applyOlderPage(
	state: ThreadState,
	page: MessagePage,
): ThreadState {
	return {
		messages: mergeMessages(state.messages, page.messages),
		hasMore: page.hasMore,
	};
}

/** Newest confirmed message id — the cursor for `after=` catch-up. */
export function newestId(state: ThreadState | undefined): string | null {
	const list = state?.messages;
	return list && list.length > 0 ? (list[list.length - 1]?.id ?? null) : null;
}

export function oldestId(state: ThreadState | undefined): string | null {
	return state?.messages[0]?.id ?? null;
}

/**
 * Gap-free catch-up: page through `after=<newest known id>` until `hasMore`
 * is false. Each page is merged as it arrives (via `onPage`) so the thread
 * fills in progressively. Returns all fetched messages.
 */
export async function catchUp(
	afterId: string,
	fetchPage: (after: string) => Promise<MessagePage>,
	onPage: (messages: Message[]) => void,
	maxPages = 50,
): Promise<Message[]> {
	const all: Message[] = [];
	let cursor = afterId;
	for (let i = 0; i < maxPages; i++) {
		const page = await fetchPage(cursor);
		if (page.messages.length > 0) {
			all.push(...page.messages);
			onPage(page.messages);
			cursor = page.messages[page.messages.length - 1]?.id ?? cursor;
		}
		if (!page.hasMore || page.messages.length === 0) break;
	}
	return all;
}

/** Messages in `incoming` that are not yet in `existing` (by id). */
export function unseen(
	existing: readonly Message[],
	incoming: readonly Message[],
): Message[] {
	const known = new Set(existing.map((m) => m.id));
	return incoming.filter((m) => !known.has(m.id));
}

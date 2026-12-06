/**
 * Realtime cache updates, copied from the web inbox (apps/admin/src/lib/inboxCache.ts) so
 * socket events update the phone's lists exactly like the web inbox. Candidate for
 * chat-core once both apps can share it.
 */
import type {
	AgentSummary,
	Conversation,
	InboxView,
	Message,
} from "@lqz/chat-core/api/schemas";
import {
	type InboxPages,
	matchesQuery,
	matchesView,
	removeConversation,
	upsertConversation,
	withMessage,
} from "@lqz/chat-core/chat/inbox";
import { ingestThread } from "@lqz/chat-core/chat/useThread";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { inboxKeys } from "./inboxQueries";

/** ["inbox", uid, "list", view, q] → view and q. */
function listParams(key: QueryKey): { view: InboxView; q: string } | null {
	const [, , , view, q] = key;
	if (typeof view !== "string" || typeof q !== "string") return null;
	return { view: view as InboxView, q };
}

/**
 * The conversation open in the thread pane. In the Unread view it stays in
 * the list while it is open, even after reading it marks it read (it would
 * otherwise vanish under the agent's cursor); the list drops it on leave.
 */
let openConversationId: string | null = null;
export function setOpenConversation(id: string | null) {
	openConversationId = id;
}
export function getOpenConversation(): string | null {
	return openConversationId;
}

/** Whether a list row should be shown: Unread hides read rows except the open one. */
export function visibleInView(
	c: Conversation,
	view: InboxView,
	openId: string | null,
): boolean {
	return view !== "unread" || c.unreadCount > 0 || c.id === openId;
}

/**
 * An authoritative conversation (from `conversation.updated` or an action
 * response): store it and move it into / out of / within every cached list.
 */
export function applyConversation(
	qc: QueryClient,
	uid: string,
	conv: Conversation,
) {
	qc.setQueryData<Conversation>(inboxKeys.conversation(uid, conv.id), conv);
	for (const [key] of qc.getQueriesData<InboxPages>({
		queryKey: inboxKeys.lists(uid),
	})) {
		const params = listParams(key);
		if (!params) continue;
		qc.setQueryData<InboxPages>(key, (data) => {
			if (!data) return data;
			const keepOpen =
				params.view === "unread" &&
				conv.id === openConversationId &&
				data.pages.some((p) => p.conversations.some((x) => x.id === conv.id));
			const belongs =
				(matchesView(conv, params.view, uid) || keepOpen) &&
				matchesQuery(conv, params.q);
			return upsertConversation(data, conv, belongs);
		});
	}
}

/**
 * `conversation.deleted`: the customer deleted their account. Remove the
 * conversation from every list and forget its cached detail and thread.
 */
export function deleteConversation(qc: QueryClient, uid: string, id: string) {
	for (const [key] of qc.getQueriesData<InboxPages>({
		queryKey: inboxKeys.lists(uid),
	})) {
		qc.setQueryData<InboxPages>(key, (data) =>
			data ? removeConversation(data, id) : data,
		);
	}
	qc.removeQueries({ queryKey: inboxKeys.conversation(uid, id) });
	qc.removeQueries({ queryKey: inboxKeys.thread(uid, id) });
}

/** Patch a conversation we already know (e.g. read marker moved locally). */
export function patchConversation(
	qc: QueryClient,
	uid: string,
	id: string,
	fn: (c: Conversation) => Conversation,
) {
	const known =
		qc.getQueryData<Conversation>(inboxKeys.conversation(uid, id)) ??
		findInLists(qc, uid, id);
	if (known) applyConversation(qc, uid, fn(known));
}

export function findInLists(
	qc: QueryClient,
	uid: string,
	id: string,
): Conversation | undefined {
	for (const [, data] of qc.getQueriesData<InboxPages>({
		queryKey: inboxKeys.lists(uid),
	})) {
		for (const page of data?.pages ?? []) {
			const c = page.conversations.find((x) => x.id === id);
			if (c) return c;
		}
	}
	return undefined;
}

/**
 * A live `message.created`: merge it into the thread if that thread is
 * cached, and update previews/unread/order right away (the server's
 * `conversation.updated` follows and replaces the estimate). Returns the
 * messages that were new to a cached thread.
 */
export function applyMessage(
	qc: QueryClient,
	uid: string,
	message: Message,
): Message[] {
	const fresh = ingestThread(
		qc,
		inboxKeys.thread(uid, message.conversationId),
		[message],
	);
	const known =
		qc.getQueryData<Conversation>(
			inboxKeys.conversation(uid, message.conversationId),
		) ?? findInLists(qc, uid, message.conversationId);
	if (known) {
		const next = withMessage(known, message);
		if (next !== known) applyConversation(qc, uid, next);
	}
	return fresh;
}

export function applyAgentPresence(
	qc: QueryClient,
	uid: string,
	agentId: string,
	online: boolean,
) {
	qc.setQueryData<AgentSummary[]>(inboxKeys.agents(uid), (list) =>
		list?.map((a) => (a.id === agentId ? { ...a, online } : a)),
	);
}

/** A customer came online / went offline (`customer.presence`). */
export function applyCustomerPresence(
	qc: QueryClient,
	uid: string,
	customerId: string,
	online: boolean,
) {
	qc.setQueryData<string[]>(inboxKeys.onlineCustomers(uid), (ids) => {
		if (!ids) return ids; // not loaded yet: the fetch will include it
		const has = ids.includes(customerId);
		if (online === has) return ids;
		return online
			? [...ids, customerId]
			: ids.filter((id) => id !== customerId);
	});
}

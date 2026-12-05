import {
	getAgentConversation,
	getCustomer,
	getInboxCounts,
	listAgents,
	listInbox,
} from "@lqz/chat-core/api/endpoints";
import type { InboxView } from "@lqz/chat-core/api/schemas";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

export const INBOX_TITLE = "LQZ Inbox";

/** All agent-side caches live under ["inbox", agentId] so sign-out drops them at once. */
export const inboxKeys = {
	all: ["inbox"] as const,
	root: (uid: string) => ["inbox", uid] as const,
	lists: (uid: string) => ["inbox", uid, "list"] as const,
	list: (uid: string, view: InboxView, q: string) =>
		["inbox", uid, "list", view, q] as const,
	counts: (uid: string) => ["inbox", uid, "counts"] as const,
	conversations: (uid: string) => ["inbox", uid, "conversation"] as const,
	conversation: (uid: string, id: string) =>
		["inbox", uid, "conversation", id] as const,
	threads: (uid: string) => ["inbox", uid, "thread"] as const,
	thread: (uid: string, id: string) => ["inbox", uid, "thread", id] as const,
	customer: (uid: string, customerId: string) =>
		["inbox", uid, "customer", customerId] as const,
	agents: (uid: string) => ["inbox", uid, "agents"] as const,
};

export const PAGE_SIZE = 30;

export const listQuery = (uid: string, view: InboxView, q: string) =>
	infiniteQueryOptions({
		queryKey: inboxKeys.list(uid, view, q),
		queryFn: ({ pageParam, signal }) =>
			listInbox({ view, q, cursor: pageParam, limit: PAGE_SIZE }, signal),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.nextCursor,
		// Kept current by realtime events; refetched on every reconnect.
		staleTime: 60_000,
	});

export const countsQuery = (uid: string) =>
	queryOptions({
		queryKey: inboxKeys.counts(uid),
		queryFn: ({ signal }) => getInboxCounts(signal),
		staleTime: 60_000,
	});

export const conversationQuery = (uid: string, id: string) =>
	queryOptions({
		queryKey: inboxKeys.conversation(uid, id),
		queryFn: ({ signal }) => getAgentConversation(id, signal),
		staleTime: 60_000,
	});

export const customerQuery = (uid: string, customerId: string) =>
	queryOptions({
		queryKey: inboxKeys.customer(uid, customerId),
		queryFn: ({ signal }) => getCustomer(customerId, signal),
		staleTime: 60_000,
	});

export const agentsQuery = (uid: string) =>
	queryOptions({
		queryKey: inboxKeys.agents(uid),
		queryFn: ({ signal }) => listAgents(signal),
		staleTime: 5 * 60_000,
	});

import { queryOptions } from "@tanstack/react-query";
import {
	getAuthConfig,
	getChatStatus,
	getConversation,
	getMe,
	getMyNote,
	listPayoutTags,
} from "../api/endpoints";

export const chatKeys = {
	authConfig: ["auth", "config"] as const,
	me: ["auth", "me"] as const,
	conversation: (userId: string) => ["chat", userId, "conversation"] as const,
	thread: (userId: string) => ["chat", userId, "thread"] as const,
	payoutTags: (userId: string) => ["chat", userId, "payout-tags"] as const,
	note: (userId: string) => ["chat", userId, "note"] as const,
	status: ["chat-status"] as const,
	all: ["chat"] as const,
};

export const authConfigQuery = queryOptions({
	queryKey: chatKeys.authConfig,
	queryFn: ({ signal }) => getAuthConfig(signal),
	staleTime: 5 * 60_000,
});

export const meQuery = queryOptions({
	queryKey: chatKeys.me,
	queryFn: ({ signal }) => getMe(signal),
	staleTime: 60_000,
});

export const conversationQuery = (userId: string) =>
	queryOptions({
		queryKey: chatKeys.conversation(userId),
		queryFn: ({ signal }) => getConversation(signal),
		staleTime: Number.POSITIVE_INFINITY,
	});

/** Whether any agent is connected (public). Refreshed by `presence` events and on reconnect. */
export const chatStatusQuery = queryOptions({
	queryKey: chatKeys.status,
	queryFn: ({ signal }) => getChatStatus(signal),
	staleTime: 60_000,
});

/** The customer's own note for the team (docs/api/notes-v1.md). */
export const myNoteQuery = (userId: string) =>
	queryOptions({
		queryKey: chatKeys.note(userId),
		queryFn: ({ signal }) => getMyNote(signal),
		staleTime: 5 * 60_000,
	});

/** The customer's own payout tags (docs/api/cashout-v1.md). */
export const payoutTagsQuery = (userId: string) =>
	queryOptions({
		queryKey: chatKeys.payoutTags(userId),
		queryFn: ({ signal }) => listPayoutTags(signal),
		staleTime: 5 * 60_000,
	});

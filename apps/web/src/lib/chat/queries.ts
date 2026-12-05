import { queryOptions } from "@tanstack/react-query";
import { getAuthConfig, getConversation, getMe } from "#/lib/api/endpoints";

export const chatKeys = {
	authConfig: ["auth", "config"] as const,
	me: ["auth", "me"] as const,
	conversation: (userId: string) => ["chat", userId, "conversation"] as const,
	thread: (userId: string) => ["chat", userId, "thread"] as const,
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

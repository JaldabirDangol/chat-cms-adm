import { apiFetch, isApiError } from "./client";
import {
	type AuthConfig,
	authConfigSchema,
	type Conversation,
	conversationResponseSchema,
	type DevLoginInput,
	type Message,
	type MessagePage,
	messagePageSchema,
	messageResponseSchema,
	type SendMessageInput,
	type User,
	userResponseSchema,
} from "./schemas";

export function getAuthConfig(signal?: AbortSignal): Promise<AuthConfig> {
	return apiFetch("/api/auth/config", authConfigSchema, { signal });
}

/** The signed-in user, or `null` when there is no valid session (401). */
export async function getMe(signal?: AbortSignal): Promise<User | null> {
	try {
		const { user } = await apiFetch("/api/me", userResponseSchema, { signal });
		return user;
	} catch (e) {
		if (isApiError(e) && e.status === 401) return null;
		throw e;
	}
}

export async function devLogin(input: DevLoginInput): Promise<User> {
	const { user } = await apiFetch("/api/auth/dev-login", userResponseSchema, {
		method: "POST",
		body: input,
	});
	return user;
}

export function logout(): Promise<void> {
	return apiFetch("/api/auth/logout", undefined, { method: "POST" });
}

export async function getConversation(
	signal?: AbortSignal,
): Promise<Conversation> {
	const { conversation } = await apiFetch(
		"/api/chat/conversation",
		conversationResponseSchema,
		{ signal },
	);
	return conversation;
}

/**
 * One page of messages, oldest → newest. `before` pages older history; `after`
 * returns messages strictly newer than the given id (gap-free catch-up).
 * The two are mutually exclusive.
 */
export function listMessages(
	{
		before,
		after,
		limit = 50,
	}: { before?: string; after?: string; limit?: number } = {},
	signal?: AbortSignal,
): Promise<MessagePage> {
	const params = new URLSearchParams({ limit: String(limit) });
	if (before) params.set("before", before);
	else if (after) params.set("after", after);
	return apiFetch(
		`/api/chat/conversation/messages?${params}`,
		messagePageSchema,
		{ signal },
	);
}

export async function sendMessage(input: SendMessageInput): Promise<Message> {
	const { message } = await apiFetch(
		"/api/chat/conversation/messages",
		messageResponseSchema,
		{ method: "POST", body: input },
	);
	return message;
}

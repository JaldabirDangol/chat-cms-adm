import { apiFetch, isApiError } from "./client";
import {
	type AgentSummary,
	type AuthConfig,
	agentsResponseSchema,
	authConfigSchema,
	type ChatStatus,
	type Conversation,
	type ConversationPage,
	type CustomerProfile,
	chatStatusSchema,
	conversationPageSchema,
	conversationResponseSchema,
	customerResponseSchema,
	type DevLoginInput,
	type InboxCounts,
	type InboxView,
	inboxCountsSchema,
	type Message,
	type MessagePage,
	messagePageSchema,
	messageResponseSchema,
	type PasswordLoginInput,
	type SendMessageInput,
	type User,
	userResponseSchema,
} from "./schemas";

// --- Auth -----------------------------------------------------------------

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

/** Agent email + password sign-in (only when the API reports `passwordLogin`). */
export async function passwordLogin(input: PasswordLoginInput): Promise<User> {
	const { user } = await apiFetch("/api/auth/password", userResponseSchema, {
		method: "POST",
		body: input,
	});
	return user;
}

export function logout(): Promise<void> {
	return apiFetch("/api/auth/logout", undefined, { method: "POST" });
}

// --- Messages (shared shape) ------------------------------------------------

export type ListMessagesParams = {
	before?: string;
	after?: string;
	limit?: number;
};

/** A thread's message source: the customer's own conversation or one an agent opened. */
export type MessageApi = {
	list: (
		params?: ListMessagesParams,
		signal?: AbortSignal,
	) => Promise<MessagePage>;
	send: (input: SendMessageInput) => Promise<Message>;
};

function messagesQuery({ before, after, limit = 50 }: ListMessagesParams) {
	const params = new URLSearchParams({ limit: String(limit) });
	if (before) params.set("before", before);
	else if (after) params.set("after", after);
	return params;
}

function messageApi(base: string): MessageApi {
	return {
		list: (params = {}, signal) =>
			apiFetch(`${base}/messages?${messagesQuery(params)}`, messagePageSchema, {
				signal,
			}),
		send: async (input) => {
			const { message } = await apiFetch(
				`${base}/messages`,
				messageResponseSchema,
				{ method: "POST", body: input },
			);
			return message;
		},
	};
}

// --- Customer ---------------------------------------------------------------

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

/** The signed-in customer's own conversation. */
export const customerMessages: MessageApi = messageApi(
	"/api/chat/conversation",
);

/**
 * One page of the customer's messages, oldest → newest. `before` pages older
 * history; `after` returns messages strictly newer than the given id
 * (gap-free catch-up). The two are mutually exclusive.
 */
export function listMessages(
	params: ListMessagesParams = {},
	signal?: AbortSignal,
): Promise<MessagePage> {
	return customerMessages.list(params, signal);
}

export function sendMessage(input: SendMessageInput): Promise<Message> {
	return customerMessages.send(input);
}

/** Move the customer's read marker forward (the server ignores older ids). */
export function markConversationRead(messageId: string): Promise<void> {
	return apiFetch("/api/chat/conversation/read", undefined, {
		method: "POST",
		body: { messageId },
	});
}

/** Whether at least one agent is connected. Public. */
export function getChatStatus(signal?: AbortSignal): Promise<ChatStatus> {
	return apiFetch("/api/chat/status", chatStatusSchema, { signal });
}

// --- Agent ------------------------------------------------------------------

const agentBase = (id: string) =>
	`/api/agent/conversations/${encodeURIComponent(id)}`;

/** Messages of any conversation, for agents. */
export function agentMessages(conversationId: string): MessageApi {
	return messageApi(agentBase(conversationId));
}

export function listInbox(
	{
		view,
		q,
		cursor,
		limit = 30,
	}: { view: InboxView; q?: string; cursor?: string | null; limit?: number },
	signal?: AbortSignal,
): Promise<ConversationPage> {
	const params = new URLSearchParams({ view, limit: String(limit) });
	if (q?.trim()) params.set("q", q.trim());
	if (cursor) params.set("cursor", cursor);
	return apiFetch(
		`/api/agent/conversations?${params}`,
		conversationPageSchema,
		{
			signal,
		},
	);
}

export async function getAgentConversation(
	id: string,
	signal?: AbortSignal,
): Promise<Conversation> {
	const { conversation } = await apiFetch(
		agentBase(id),
		conversationResponseSchema,
		{ signal },
	);
	return conversation;
}

export function getInboxCounts(signal?: AbortSignal): Promise<InboxCounts> {
	return apiFetch("/api/agent/conversations/counts", inboxCountsSchema, {
		signal,
	});
}

async function conversationAction(
	id: string,
	action: "assign" | "close" | "reopen",
	body?: unknown,
): Promise<Conversation> {
	const { conversation } = await apiFetch(
		`${agentBase(id)}/${action}`,
		conversationResponseSchema,
		{ method: "POST", body },
	);
	return conversation;
}

export function assignConversation(
	id: string,
	agentId: string | null,
): Promise<Conversation> {
	return conversationAction(id, "assign", { agentId });
}

export function closeConversation(id: string): Promise<Conversation> {
	return conversationAction(id, "close");
}

export function reopenConversation(id: string): Promise<Conversation> {
	return conversationAction(id, "reopen");
}

export function markAgentRead(
	conversationId: string,
	messageId: string,
): Promise<void> {
	return apiFetch(`${agentBase(conversationId)}/read`, undefined, {
		method: "POST",
		body: { messageId },
	});
}

export async function getCustomer(
	id: string,
	signal?: AbortSignal,
): Promise<CustomerProfile> {
	const { customer } = await apiFetch(
		`/api/agent/customers/${encodeURIComponent(id)}`,
		customerResponseSchema,
		{ signal },
	);
	return customer;
}

export async function listAgents(
	signal?: AbortSignal,
): Promise<AgentSummary[]> {
	const { agents } = await apiFetch("/api/agent/agents", agentsResponseSchema, {
		signal,
	});
	return agents;
}

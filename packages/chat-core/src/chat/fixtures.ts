import type { Conversation, Message } from "../api/schemas";

export const ME = "11111111-1111-4111-8111-111111111111";
export const AGENT = "22222222-2222-4222-8222-222222222222";
export const CONV = "33333333-3333-4333-8333-333333333333";

/** Test message factory. `at` is any Date-parsable string. */
export function msg(
	id: string,
	at: string,
	opts: { from?: string; clientId?: string | null; body?: string } = {},
): Message {
	const from = opts.from ?? AGENT;
	return {
		id,
		conversationId: CONV,
		clientId: opts.clientId ?? null,
		sender: {
			id: from,
			name: from === ME ? "Player One" : "Sam",
			avatarUrl: null,
			role: from === ME ? "customer" : "agent",
		},
		body: opts.body ?? `body ${id}`,
		attachments: [],
		createdAt: new Date(at).toISOString(),
	};
}

export const AGENT_2 = "44444444-4444-4444-8444-444444444444";

/** Test conversation factory (agent-v1 shape). */
export function conv(
	id: string,
	lastMessageAt: string | null,
	opts: Partial<Conversation> = {},
): Conversation {
	return {
		id,
		customer: {
			id: `cust-${id}`,
			name: `Customer ${id}`,
			email: `${id}@example.com`,
			avatarUrl: null,
			nickname: null,
			scamAlert: false,
		},
		status: "open",
		assignedAgent: null,
		lastMessage: null,
		lastMessageAt: lastMessageAt ? new Date(lastMessageAt).toISOString() : null,
		customerLastReadMessageId: null,
		agentLastReadMessageId: null,
		unreadCount: 0,
		closedAt: null,
		createdAt: "2026-12-01T00:00:00.000Z",
		...opts,
	};
}

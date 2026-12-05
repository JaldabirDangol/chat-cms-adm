import type { Message } from "#/lib/api/schemas";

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
		createdAt: new Date(at).toISOString(),
	};
}

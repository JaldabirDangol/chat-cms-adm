import { z } from "zod";
import { type ApiError, isApiError } from "../api/client";
import {
	type Attachment,
	attachmentSchema,
	type Message,
	type User,
} from "../api/schemas";

/**
 * Persistent outbox. Every outgoing message is written here (and to
 * localStorage) *before* the request, and removed only after the server
 * acknowledges it (200/201) or a confirmed message with the same `clientId`
 * shows up. Retries reuse the same `clientId`, which the API treats as
 * idempotent, so a retry can never create a duplicate.
 */

export type OutboxItem = {
	clientId: string;
	/**
	 * Target conversation. Absent for the customer (who has exactly one);
	 * set by agents, whose single outbox spans every conversation.
	 */
	conversationId?: string;
	body: string;
	/** Already uploaded files (ids are sent; the rest renders the pending message). */
	attachments?: Attachment[];
	/** When the user pressed send (ISO). Used for ordering and display. */
	createdAt: string;
	status: "pending" | "failed";
	/** Automatic attempts since the last manual retry. */
	attempts: number;
	/** Human-readable reason for `failed`. */
	error: string | null;
};

const outboxItemSchema = z.object({
	clientId: z.string().min(1),
	conversationId: z.string().min(1).optional(),
	body: z.string(),
	attachments: z.array(attachmentSchema).optional(),
	createdAt: z.string(),
	status: z.enum(["pending", "failed"]),
	attempts: z.number().int().nonnegative(),
	error: z.string().nullable(),
});

export const OUTBOX_PREFIX = "lqz.outbox.v1.";

export function outboxStorageKey(userId: string): string {
	return `${OUTBOX_PREFIX}${userId}`;
}

/** Parse stored JSON; drops anything malformed instead of throwing. */
export function parseOutbox(raw: string | null): OutboxItem[] {
	if (!raw) return [];
	let json: unknown;
	try {
		json = JSON.parse(raw);
	} catch {
		return [];
	}
	if (!Array.isArray(json)) return [];
	const items: OutboxItem[] = [];
	const seen = new Set<string>();
	for (const entry of json) {
		const parsed = outboxItemSchema.safeParse(entry);
		if (parsed.success && !seen.has(parsed.data.clientId)) {
			seen.add(parsed.data.clientId);
			items.push(parsed.data);
		}
	}
	return items;
}

export function serializeOutbox(items: readonly OutboxItem[]): string {
	return JSON.stringify(items);
}

export function createOutboxItem(
	body: string,
	clientId: string,
	now: Date,
	conversationId?: string,
	attachments: readonly Attachment[] = [],
): OutboxItem {
	return {
		clientId,
		...(conversationId ? { conversationId } : {}),
		body,
		...(attachments.length > 0 ? { attachments: [...attachments] } : {}),
		createdAt: now.toISOString(),
		status: "pending",
		attempts: 0,
		error: null,
	};
}

export function enqueue(
	items: readonly OutboxItem[],
	item: OutboxItem,
): OutboxItem[] {
	if (items.some((i) => i.clientId === item.clientId)) return [...items];
	return [...items, item];
}

export function removeItem(
	items: readonly OutboxItem[],
	clientId: string,
): OutboxItem[] {
	return items.filter((i) => i.clientId !== clientId);
}

function update(
	items: readonly OutboxItem[],
	clientId: string,
	fn: (i: OutboxItem) => OutboxItem,
): OutboxItem[] {
	return items.map((i) => (i.clientId === clientId ? fn(i) : i));
}

/** A transient failure: keep the item pending and count the attempt. */
export function markAttemptFailed(
	items: readonly OutboxItem[],
	clientId: string,
): OutboxItem[] {
	return update(items, clientId, (i) => ({ ...i, attempts: i.attempts + 1 }));
}

/** A permanent failure: stop retrying until the user asks. */
export function markFailed(
	items: readonly OutboxItem[],
	clientId: string,
	error: string,
): OutboxItem[] {
	return update(items, clientId, (i) => ({ ...i, status: "failed", error }));
}

/** Manual retry: back to pending with a fresh attempt counter. */
export function markRetry(
	items: readonly OutboxItem[],
	clientId: string,
): OutboxItem[] {
	return update(items, clientId, (i) => ({
		...i,
		status: "pending",
		attempts: 0,
		error: null,
	}));
}

/** Drop items the server has already confirmed (matched by `clientId`). */
export function reconcile(
	items: readonly OutboxItem[],
	confirmed: readonly Message[],
	userId: string,
): OutboxItem[] {
	const done = new Set(
		confirmed
			.filter((m) => m.sender.id === userId && m.clientId)
			.map((m) => m.clientId),
	);
	if (done.size === 0) return items as OutboxItem[];
	const next = items.filter((i) => !done.has(i.clientId));
	return next.length === items.length ? (items as OutboxItem[]) : next;
}

/** Items for one conversation (customer items carry no id and always match). */
export function itemsFor(
	items: readonly OutboxItem[],
	conversationId: string,
): OutboxItem[] {
	return items.filter(
		(i) =>
			i.conversationId === undefined || i.conversationId === conversationId,
	);
}

/** Next item to send: the oldest pending one (sends stay in order). */
export function nextPending(items: readonly OutboxItem[]): OutboxItem | null {
	return items.find((i) => i.status === "pending") ?? null;
}

/** The request body for an outbox item. */
export function sendInput(item: OutboxItem): {
	body: string;
	clientId: string;
	attachmentIds?: string[];
} {
	const ids = item.attachments?.map((a) => a.id) ?? [];
	return {
		body: item.body,
		clientId: item.clientId,
		...(ids.length > 0 ? { attachmentIds: ids } : {}),
	};
}

export type SendErrorKind = "retry" | "fail" | "reauth";

/**
 * Network, 5xx and 429 are transient → keep retrying.
 * 401 → session gone: keep the item (it is stored per user) and re-check auth.
 * Other 4xx (validation, forbidden, not found, bad request) → failed.
 */
export function classifySendError(e: unknown): SendErrorKind {
	if (!isApiError(e)) return "retry";
	const err = e as ApiError;
	if (err.status === 401) return "reauth";
	if (err.status === 0 || err.status === 429 || err.status >= 500) {
		return "retry";
	}
	if (err.code === "network" || err.code === "invalid_response") return "retry";
	return "fail";
}

export function failureMessage(e: unknown): string {
	if (isApiError(e) && e.message) return e.message;
	return "This message could not be sent.";
}

/** A message-shaped view of an outbox item for rendering in the thread. */
export type LocalMessage = Message & {
	local: {
		status: "pending" | "failed";
		error: string | null;
		attempts: number;
	};
};

export function toLocalMessage(
	item: OutboxItem,
	user: Pick<User, "id" | "name" | "avatarUrl" | "role">,
	conversationId: string,
): LocalMessage {
	return {
		id: `local:${item.clientId}`,
		conversationId,
		clientId: item.clientId,
		sender: {
			id: user.id,
			name: user.name,
			avatarUrl: user.avatarUrl,
			role: user.role,
		},
		body: item.body,
		attachments: item.attachments ?? [],
		createdAt: item.createdAt,
		local: { status: item.status, error: item.error, attempts: item.attempts },
	};
}

export type ThreadMessage = Message & { local?: LocalMessage["local"] };

/**
 * What the thread shows: confirmed messages, then outbox items not yet
 * confirmed (deduped by `clientId`), in send order.
 */
export function threadView(
	confirmed: readonly Message[],
	outbox: readonly OutboxItem[],
	user: Pick<User, "id" | "name" | "avatarUrl" | "role">,
	conversationId: string,
): ThreadMessage[] {
	const confirmedClientIds = new Set(
		confirmed.filter((m) => m.sender.id === user.id).map((m) => m.clientId),
	);
	const local = itemsFor(outbox, conversationId)
		.filter((i) => !confirmedClientIds.has(i.clientId))
		.map((i) => toLocalMessage(i, user, conversationId));
	return [...confirmed, ...local];
}

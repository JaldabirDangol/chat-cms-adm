import { z } from "zod";

/** Zod schemas for the Chat API v1 contract (docs/api/chat-v1.md). */

export const MAX_MESSAGE_LENGTH = 4000;

const role = z.enum(["customer", "agent"]);
const timestamp = z.string().refine((s) => !Number.isNaN(Date.parse(s)), {
	message: "Invalid timestamp",
});

export const userSchema = z.object({
	id: z.string(),
	email: z.string(),
	name: z.string(),
	avatarUrl: z.string().nullable(),
	role,
});

export const messageSchema = z.object({
	id: z.string(),
	conversationId: z.string(),
	clientId: z.string().nullable(),
	sender: z.object({
		id: z.string(),
		name: z.string(),
		avatarUrl: z.string().nullable(),
		role,
	}),
	body: z.string(),
	createdAt: timestamp,
});

export const conversationSchema = z.object({
	id: z.string(),
	customer: z.object({
		id: z.string(),
		name: z.string(),
		email: z.string(),
		avatarUrl: z.string().nullable(),
	}),
	status: z.enum(["open", "closed"]),
	lastMessageAt: timestamp.nullable(),
	createdAt: timestamp,
});

export const authConfigSchema = z.object({
	google: z.boolean(),
	devLogin: z.boolean(),
});

export const errorBodySchema = z.object({
	error: z.object({ code: z.string(), message: z.string() }),
});

export const userResponseSchema = z.object({ user: userSchema });
export const conversationResponseSchema = z.object({
	conversation: conversationSchema,
});
export const messageResponseSchema = z.object({ message: messageSchema });
export const messagePageSchema = z.object({
	messages: z.array(messageSchema),
	hasMore: z.boolean(),
});

/** Server → client WebSocket frames. Unknown types are ignored by the client. */
export const socketEventSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("message.created"), message: messageSchema }),
	z.object({ type: z.literal("pong") }),
]);

/** What the composer may send. Mirrors the server rule: 1..4000 chars after trim. */
export const messageBodySchema = z
	.string()
	.trim()
	.min(1, "Write a message first.")
	.max(
		MAX_MESSAGE_LENGTH,
		`Messages can be up to ${MAX_MESSAGE_LENGTH} characters.`,
	);

export const sendMessageInputSchema = z.object({
	body: messageBodySchema,
	clientId: z.uuid(),
});

export const devLoginInputSchema = z.object({
	email: z.email("Enter a valid email address.").trim(),
	name: z.string().trim().min(1, "Enter a display name.").max(80),
});

export type User = z.infer<typeof userSchema>;
export type Message = z.infer<typeof messageSchema>;
export type Conversation = z.infer<typeof conversationSchema>;
export type AuthConfig = z.infer<typeof authConfigSchema>;
export type MessagePage = z.infer<typeof messagePageSchema>;
export type SocketEvent = z.infer<typeof socketEventSchema>;
export type SendMessageInput = z.infer<typeof sendMessageInputSchema>;
export type DevLoginInput = z.infer<typeof devLoginInputSchema>;

import { z } from "zod";

/**
 * Zod schemas for the Chat API v1 contract (docs/api/chat-v1.md) and its
 * phase-3 extension (docs/api/agent-v1.md).
 */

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

export const agentRefSchema = z.object({
	id: z.string(),
	name: z.string(),
	avatarUrl: z.string().nullable(),
});

export const conversationStatusSchema = z.enum(["open", "closed"]);

export const conversationSchema = z.object({
	id: z.string(),
	customer: z.object({
		id: z.string(),
		name: z.string(),
		email: z.string(),
		avatarUrl: z.string().nullable(),
	}),
	status: conversationStatusSchema,
	assignedAgent: agentRefSchema.nullable(),
	/** For list previews. */
	lastMessage: messageSchema.nullable(),
	lastMessageAt: timestamp.nullable(),
	/** Drives "Seen" on agent messages. */
	customerLastReadMessageId: z.string().nullable(),
	/** Drives "Seen" on customer messages. */
	agentLastReadMessageId: z.string().nullable(),
	/** For the viewer: messages from the other side after the viewer's read marker. */
	unreadCount: z.number().int().nonnegative(),
	closedAt: timestamp.nullable(),
	createdAt: timestamp,
});

export const customerProfileSchema = z.object({
	id: z.string(),
	name: z.string(),
	email: z.string(),
	avatarUrl: z.string().nullable(),
	createdAt: timestamp,
	conversationId: z.string().nullable(),
	messageCount: z.number().int().nonnegative(),
	firstMessageAt: timestamp.nullable(),
});

export const agentSummarySchema = agentRefSchema.extend({
	email: z.string(),
	online: z.boolean(),
});

export const authConfigSchema = z.object({
	google: z.boolean(),
	devLogin: z.boolean(),
	passwordLogin: z.boolean(),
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

export const conversationPageSchema = z.object({
	conversations: z.array(conversationSchema),
	nextCursor: z.string().nullable(),
});
export const inboxCountsSchema = z.object({
	all: z.number().int().nonnegative(),
	unassigned: z.number().int().nonnegative(),
	mine: z.number().int().nonnegative(),
	unread: z.number().int().nonnegative(),
});
export const chatStatusSchema = z.object({ agentsOnline: z.boolean() });
export const customerResponseSchema = z.object({
	customer: customerProfileSchema,
});
export const agentsResponseSchema = z.object({
	agents: z.array(agentSummarySchema),
});

export const inboxViews = ["all", "unassigned", "mine", "closed"] as const;
export const inboxViewSchema = z.enum(inboxViews);

/** Server → client WebSocket frames. Unknown types are ignored by the client. */
export const socketEventSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("message.created"), message: messageSchema }),
	z.object({
		type: z.literal("conversation.updated"),
		conversation: conversationSchema,
	}),
	z.object({
		type: z.literal("typing"),
		conversationId: z.string(),
		user: z.object({ id: z.string(), name: z.string(), role }),
		isTyping: z.boolean(),
	}),
	z.object({ type: z.literal("presence"), agentsOnline: z.boolean() }),
	z.object({
		type: z.literal("agent.presence"),
		agentId: z.string(),
		online: z.boolean(),
	}),
	z.object({ type: z.literal("pong") }),
]);

/** Client → server frames. */
export type ClientFrame =
	| { type: "ping" }
	| { type: "typing"; conversationId?: string; isTyping: boolean };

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

export const passwordLoginInputSchema = z.object({
	// Trim before validating so a pasted trailing space is not "invalid".
	email: z.string().trim().pipe(z.email("Enter a valid email address.")),
	password: z.string().min(1, "Enter your password.").max(200),
});

export type User = z.infer<typeof userSchema>;
export type Message = z.infer<typeof messageSchema>;
export type Conversation = z.infer<typeof conversationSchema>;
export type ConversationStatus = z.infer<typeof conversationStatusSchema>;
export type AgentRef = z.infer<typeof agentRefSchema>;
export type AgentSummary = z.infer<typeof agentSummarySchema>;
export type CustomerProfile = z.infer<typeof customerProfileSchema>;
export type ConversationPage = z.infer<typeof conversationPageSchema>;
export type InboxCounts = z.infer<typeof inboxCountsSchema>;
export type InboxView = z.infer<typeof inboxViewSchema>;
export type ChatStatus = z.infer<typeof chatStatusSchema>;
export type AuthConfig = z.infer<typeof authConfigSchema>;
export type MessagePage = z.infer<typeof messagePageSchema>;
export type SocketEvent = z.infer<typeof socketEventSchema>;
export type TypingEvent = Extract<SocketEvent, { type: "typing" }>;
export type SendMessageInput = z.infer<typeof sendMessageInputSchema>;
export type DevLoginInput = z.infer<typeof devLoginInputSchema>;
export type PasswordLoginInput = z.infer<typeof passwordLoginInputSchema>;

import { describe, expect, test } from "bun:test";
import {
	agentSummarySchema,
	authConfigSchema,
	chatStatusSchema,
	conversationPageSchema,
	conversationSchema,
	customerProfileSchema,
	devLoginInputSchema,
	inboxCountsSchema,
	MAX_MESSAGE_LENGTH,
	messagePageSchema,
	messageSchema,
	passwordLoginInputSchema,
	sendMessageInputSchema,
	socketEventSchema,
	userSchema,
} from "./schemas";

const message = {
	id: "a0000000-0000-4000-8000-000000000001",
	conversationId: "c0000000-0000-4000-8000-000000000001",
	clientId: null,
	sender: { id: "u1", name: "Sam", avatarUrl: null, role: "agent" },
	body: "Hello",
	createdAt: "2026-12-05T10:00:00Z",
} as const;

describe("schemas", () => {
	test("user: valid and invalid role", () => {
		const user = {
			id: "u1",
			email: "a@b.co",
			name: "A",
			avatarUrl: "https://x/y.png",
			role: "customer",
		} as const;
		expect(userSchema.parse(user)).toEqual(user);
		expect(userSchema.safeParse({ ...user, role: "admin" }).success).toBe(
			false,
		);
		expect(
			userSchema.safeParse({ ...user, avatarUrl: undefined }).success,
		).toBe(false);
	});

	test("message: valid, bad timestamp, missing sender", () => {
		expect(messageSchema.parse(message)).toEqual(message);
		expect(
			messageSchema.safeParse({ ...message, createdAt: "yesterday" }).success,
		).toBe(false);
		const { sender: _s, ...noSender } = message;
		expect(messageSchema.safeParse(noSender).success).toBe(false);
	});

	test("message page", () => {
		expect(
			messagePageSchema.parse({ messages: [message], hasMore: true }).hasMore,
		).toBe(true);
		expect(messagePageSchema.safeParse({ messages: [message] }).success).toBe(
			false,
		);
	});

	const conversation = {
		id: "c1",
		customer: { id: "u1", name: "A", email: "a@b.co", avatarUrl: null },
		status: "open",
		assignedAgent: { id: "u2", name: "Sam", avatarUrl: null },
		lastMessage: message,
		lastMessageAt: "2026-12-05T10:00:00Z",
		customerLastReadMessageId: null,
		agentLastReadMessageId: message.id,
		unreadCount: 2,
		closedAt: null,
		createdAt: "2026-12-05T10:00:00Z",
	} as const;

	test("conversation (agent-v1 shape)", () => {
		expect(conversationSchema.parse(conversation)).toEqual(conversation);
		expect(
			conversationSchema.safeParse({ ...conversation, status: "archived" })
				.success,
		).toBe(false);
		// Brand-new conversation: nothing yet.
		expect(
			conversationSchema.safeParse({
				...conversation,
				assignedAgent: null,
				lastMessage: null,
				lastMessageAt: null,
				agentLastReadMessageId: null,
				unreadCount: 0,
			}).success,
		).toBe(true);
		expect(
			conversationSchema.safeParse({ ...conversation, unreadCount: -1 })
				.success,
		).toBe(false);
		// The phase-2 shape is no longer accepted.
		const { assignedAgent: _a, unreadCount: _u, ...old } = conversation;
		expect(conversationSchema.safeParse(old).success).toBe(false);
	});

	test("conversation page, counts, status", () => {
		expect(
			conversationPageSchema.parse({
				conversations: [conversation],
				nextCursor: "opaque",
			}).nextCursor,
		).toBe("opaque");
		expect(
			conversationPageSchema.safeParse({ conversations: [] }).success,
		).toBe(false);
		expect(
			inboxCountsSchema.parse({ all: 3, unassigned: 1, mine: 2, unread: 1 })
				.unread,
		).toBe(1);
		expect(inboxCountsSchema.safeParse({ all: 3 }).success).toBe(false);
		expect(chatStatusSchema.parse({ agentsOnline: true }).agentsOnline).toBe(
			true,
		);
	});

	test("customer profile and agent summary", () => {
		const profile = {
			id: "u1",
			name: "A",
			email: "a@b.co",
			avatarUrl: null,
			createdAt: "2026-12-01T10:00:00Z",
			conversationId: "c1",
			messageCount: 12,
			firstMessageAt: "2026-12-01T10:05:00Z",
		};
		expect(customerProfileSchema.parse(profile)).toEqual(profile);
		expect(
			customerProfileSchema.safeParse({ ...profile, messageCount: "12" })
				.success,
		).toBe(false);
		const agent = {
			id: "u2",
			name: "Sam",
			avatarUrl: null,
			email: "s@x.co",
			online: true,
		};
		expect(agentSummarySchema.parse(agent)).toEqual(agent);
		expect(
			agentSummarySchema.safeParse({ ...agent, online: undefined }).success,
		).toBe(false);
	});

	test("auth config", () => {
		expect(
			authConfigSchema.parse({
				google: false,
				devLogin: true,
				passwordLogin: true,
			}),
		).toEqual({ google: false, devLogin: true, passwordLogin: true });
		expect(authConfigSchema.safeParse({ google: "yes" }).success).toBe(false);
		expect(
			authConfigSchema.safeParse({ google: false, devLogin: false }).success,
		).toBe(false);
	});

	test("socket events", () => {
		expect(socketEventSchema.parse({ type: "pong" }).type).toBe("pong");
		const ev = socketEventSchema.parse({ type: "message.created", message });
		expect(ev.type === "message.created" && ev.message.id).toBe(message.id);
		const up = socketEventSchema.parse({
			type: "conversation.updated",
			conversation,
		});
		expect(up.type === "conversation.updated" && up.conversation.id).toBe("c1");
		const typing = socketEventSchema.parse({
			type: "typing",
			conversationId: "c1",
			user: { id: "u1", name: "A", role: "customer" },
			isTyping: true,
		});
		expect(typing.type === "typing" && typing.isTyping).toBe(true);
		expect(socketEventSchema.safeParse({ type: "typing" }).success).toBe(false);
		expect(
			socketEventSchema.parse({ type: "presence", agentsOnline: false }).type,
		).toBe("presence");
		expect(
			socketEventSchema.parse({
				type: "agent.presence",
				agentId: "u2",
				online: true,
			}).type,
		).toBe("agent.presence");
		expect(socketEventSchema.safeParse({ type: "mystery" }).success).toBe(
			false,
		);
	});

	test("send input: trims, enforces 1..4000 and uuid", () => {
		const clientId = "0f8fad5b-d9cb-469f-a165-70867728950e";
		expect(
			sendMessageInputSchema.parse({ body: "  hi  ", clientId }).body,
		).toBe("hi");
		expect(
			sendMessageInputSchema.safeParse({ body: "   ", clientId }).success,
		).toBe(false);
		expect(
			sendMessageInputSchema.safeParse({
				body: "x".repeat(MAX_MESSAGE_LENGTH + 1),
				clientId,
			}).success,
		).toBe(false);
		expect(
			sendMessageInputSchema.safeParse({
				body: "x".repeat(MAX_MESSAGE_LENGTH),
				clientId,
			}).success,
		).toBe(true);
		expect(
			sendMessageInputSchema.safeParse({ body: "hi", clientId: "nope" })
				.success,
		).toBe(false);
	});

	test("password login input", () => {
		expect(
			passwordLoginInputSchema.safeParse({ email: " a@b.co ", password: "p w" })
				.data,
		).toEqual({ email: "a@b.co", password: "p w" });
		expect(
			passwordLoginInputSchema.safeParse({ email: "nope", password: "x" })
				.success,
		).toBe(false);
		expect(
			passwordLoginInputSchema.safeParse({ email: "a@b.co", password: "" })
				.success,
		).toBe(false);
		expect(
			passwordLoginInputSchema.safeParse({
				email: "a@b.co",
				password: "x".repeat(201),
			}).success,
		).toBe(false);
	});

	test("dev login input", () => {
		expect(
			devLoginInputSchema.safeParse({ email: "a@b.co", name: " Ann " }).data
				?.name,
		).toBe("Ann");
		expect(
			devLoginInputSchema.safeParse({ email: "not-an-email", name: "A" })
				.success,
		).toBe(false);
		expect(
			devLoginInputSchema.safeParse({ email: "a@b.co", name: "  " }).success,
		).toBe(false);
	});
});

import { describe, expect, test } from "bun:test";
import {
	authConfigSchema,
	conversationSchema,
	devLoginInputSchema,
	MAX_MESSAGE_LENGTH,
	messagePageSchema,
	messageSchema,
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

	test("conversation", () => {
		const c = {
			id: "c1",
			customer: { id: "u1", name: "A", email: "a@b.co", avatarUrl: null },
			status: "open",
			lastMessageAt: null,
			createdAt: "2026-12-05T10:00:00Z",
		} as const;
		expect(conversationSchema.parse(c)).toEqual(c);
		expect(
			conversationSchema.safeParse({ ...c, status: "archived" }).success,
		).toBe(false);
	});

	test("auth config", () => {
		expect(authConfigSchema.parse({ google: false, devLogin: true })).toEqual({
			google: false,
			devLogin: true,
		});
		expect(authConfigSchema.safeParse({ google: "yes" }).success).toBe(false);
	});

	test("socket events", () => {
		expect(socketEventSchema.parse({ type: "pong" }).type).toBe("pong");
		const ev = socketEventSchema.parse({ type: "message.created", message });
		expect(ev.type === "message.created" && ev.message.id).toBe(message.id);
		expect(socketEventSchema.safeParse({ type: "typing" }).success).toBe(false);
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

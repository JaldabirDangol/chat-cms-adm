import { describe, expect, test } from "bun:test";
import {
	type Attachment,
	agentLiveWinSchema,
	agentSummarySchema,
	authConfigSchema,
	chatStatusSchema,
	conversationPageSchema,
	conversationSchema,
	customerProfileSchema,
	deviceLabel,
	deviceSessionsResponseSchema,
	devLoginInputSchema,
	galleryCategoriesResponseSchema,
	galleryPhotoPageSchema,
	galleryPhotoSchema,
	inboxCountsSchema,
	isWebUrl,
	liveWinSchema,
	MAX_MESSAGE_LENGTH,
	type Message,
	messagePageSchema,
	messageSchema,
	passwordLoginInputSchema,
	publicLiveWinsSchema,
	quietPageSchema,
	sendMessageInputSchema,
	settingsSchema,
	socketEventSchema,
	statsSchema,
	userSchema,
	visitorStatsSchema,
} from "./schemas";

const message: Message = {
	id: "a0000000-0000-4000-8000-000000000001",
	conversationId: "c0000000-0000-4000-8000-000000000001",
	clientId: null,
	sender: { id: "u1", name: "Sam", avatarUrl: null, role: "agent" },
	body: "Hello",
	attachments: [],
	createdAt: "2026-12-05T10:00:00Z",
};

const image: Attachment = {
	id: "f0000000-0000-4000-8000-000000000001",
	kind: "image",
	name: "receipt.png",
	contentType: "image/png",
	size: 1200,
	width: 640,
	height: 480,
	url: "/api/attachments/f0000000-0000-4000-8000-000000000001",
};

describe("schemas", () => {
	test("user: valid and invalid role", () => {
		const user = {
			id: "u1",
			email: "a@b.co",
			name: "A",
			avatarUrl: "https://x/y.png",
			role: "customer",
		} as const;
		// customAvatar defaults to false for APIs before profile-v1.
		expect(userSchema.parse(user)).toEqual({ ...user, customAvatar: false });
		expect(
			userSchema.parse({
				...user,
				avatarUrl: "/api/avatars/a1",
				customAvatar: true,
			}).customAvatar,
		).toBe(true);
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

	test("message attachments: default [], shape, same-origin url only", () => {
		const { attachments: _a, ...older } = message;
		expect(messageSchema.parse(older).attachments).toEqual([]);
		const withImage = { ...message, body: "", attachments: [image] };
		expect(messageSchema.parse(withImage)).toEqual(withImage);
		expect(
			messageSchema.safeParse({
				...message,
				attachments: [{ ...image, url: "https://evil.example/x.png" }],
			}).success,
		).toBe(false);
		expect(
			messageSchema.safeParse({
				...message,
				attachments: [{ ...image, kind: "video" }],
			}).success,
		).toBe(false);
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
		customer: {
			id: "u1",
			name: "A",
			email: "a@b.co",
			avatarUrl: null,
			nickname: "VIP",
			scamAlert: true,
		},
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
			notes: {
				nickname: "VIP",
				agentNote: "Team only",
				agentNoteUpdatedAt: "2026-12-05T10:00:00Z",
				agentNoteUpdatedBy: { id: "u2", name: "Sam", avatarUrl: null },
				customerNote: "Game ID 1",
				customerNoteUpdatedAt: "2026-12-05T10:00:00Z",
				scamAlert: {
					reason: "Chargeback",
					flaggedAt: "2026-12-05T10:00:00Z",
					flaggedBy: { id: "u2", name: "Sam", avatarUrl: null },
				},
			},
			payoutTags: [
				{
					id: "t1",
					name: "$vip",
					imageUrl: "/api/payout-tags/f1",
					updatedAt: "2026-12-05T10:00:00Z",
				},
			],
			cashout: {
				id: "k1",
				customer: {
					id: "u1",
					name: "A",
					avatarUrl: null,
					payoutTags: [],
				},
				conversationId: "c1",
				amountCents: 2550,
				note: null,
				status: "pending" as const,
				createdAt: "2026-12-06T10:00:00Z",
				createdBy: { id: "u2", name: "Sam", avatarUrl: null },
				clearedAt: null,
				clearedBy: null,
			},
		};
		expect(customerProfileSchema.parse(profile)).toEqual(profile);
		// Older API without payout fields: tags default to [], cashout to null.
		const { payoutTags: _t, cashout: _c, ...noPayout } = profile;
		expect(customerProfileSchema.parse(noPayout).payoutTags).toEqual([]);
		expect(customerProfileSchema.parse(noPayout).cashout).toBeNull();
		// Older API without notes/nickname: defaults to empty.
		const { notes: _n, ...older } = profile;
		expect(customerProfileSchema.parse(older).notes.agentNote).toBeNull();
		expect(
			conversationSchema.parse({
				...conversation,
				customer: { id: "u1", name: "A", email: "a@b.co", avatarUrl: null },
			}).customer.nickname,
		).toBeNull();
		expect(
			conversationSchema.parse({
				...conversation,
				customer: { id: "u1", name: "A", email: "a@b.co", avatarUrl: null },
			}).customer.scamAlert,
		).toBe(false);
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
		).toEqual({
			google: false,
			devLogin: true,
			passwordLogin: true,
			supportName: "Lucy Queen Zone", // default for an older API
		});
		expect(
			authConfigSchema.parse({
				google: false,
				devLogin: false,
				passwordLogin: false,
				supportName: "LQZ Team",
			}).supportName,
		).toBe("LQZ Team");
		expect(authConfigSchema.safeParse({ google: "yes" }).success).toBe(false);
		expect(
			authConfigSchema.safeParse({ google: false, devLogin: false }).success,
		).toBe(false);
	});

	test("socket events", () => {
		expect(socketEventSchema.parse({ type: "pong" }).type).toBe("pong");
		expect(
			socketEventSchema.parse({
				type: "conversation.deleted",
				conversationId: "c1",
			}),
		).toEqual({ type: "conversation.deleted", conversationId: "c1" });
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

	test("send input: empty body allowed only with attachments (max 10)", () => {
		const clientId = "0f8fad5b-d9cb-469f-a165-70867728950e";
		expect(
			sendMessageInputSchema.safeParse({
				body: "  ",
				clientId,
				attachmentIds: [image.id],
			}).success,
		).toBe(true);
		expect(
			sendMessageInputSchema.safeParse({
				body: "",
				clientId,
				attachmentIds: [],
			}).success,
		).toBe(false);
		expect(
			sendMessageInputSchema.safeParse({
				body: "x",
				clientId,
				attachmentIds: Array.from({ length: 11 }, () => image.id),
			}).success,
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

describe("statsSchema", () => {
	const period = {
		from: "2026-03-18T00:00:00Z",
		customers: 2,
		previousCustomers: 1,
		newCustomers: 1,
		customerMessages: 3,
		teamMessages: 1,
		waits: 2,
		answered: 1,
		medianFirstReplySeconds: 600,
	};
	const stats = {
		timezone: "Asia/Kathmandu",
		generatedAt: "2026-03-18T09:15:00Z",
		today: period,
		week: { ...period, medianFirstReplySeconds: null },
		month: period,
		totalCustomers: 3,
		waiting: { conversations: 1, oldestSince: "2026-03-18T06:15:00Z" },
		daily: [{ date: "2026-03-18", customers: 2, messages: 3 }],
		hourly: Array.from({ length: 24 }, () => 0),
		agents: [
			{ id: "a1", name: "Sam", avatarUrl: null, messages: 3, conversations: 2 },
		],
	};

	test("accepts the contract shape", () => {
		expect(statsSchema.parse(stats).week.medianFirstReplySeconds).toBeNull();
	});

	test("rejects a short hourly series, bad dates and negative counts", () => {
		expect(statsSchema.safeParse({ ...stats, hourly: [1, 2] }).success).toBe(
			false,
		);
		expect(
			statsSchema.safeParse({
				...stats,
				daily: [{ date: "18/03/2026", customers: 0, messages: 0 }],
			}).success,
		).toBe(false);
		expect(
			statsSchema.safeParse({ ...stats, today: { ...period, customers: -1 } })
				.success,
		).toBe(false);
	});
});

describe("gallery schemas", () => {
	const photo = {
		id: "p1",
		categoryId: "c1",
		url: "/api/gallery/photos/p1",
		contentType: "image/jpeg",
		width: 800,
		height: null,
		createdAt: "2026-12-05T10:00:00Z",
	};
	test("accept the contract shapes", () => {
		expect(
			galleryCategoriesResponseSchema.parse({
				categories: [{ id: "c1", name: "CA", photoCount: 3 }],
			}).categories[0].name,
		).toBe("CA");
		expect(
			galleryPhotoPageSchema.parse({ photos: [photo], nextCursor: null })
				.photos,
		).toHaveLength(1);
	});
	test("reject foreign photo URLs and empty names", () => {
		expect(
			galleryPhotoPageSchema.safeParse({
				photos: [{ ...photo, url: "https://evil.example/x.jpg" }],
				nextCursor: null,
			}).success,
		).toBe(false);
		expect(
			galleryCategoriesResponseSchema.safeParse({
				categories: [{ id: "c1", name: "", photoCount: 0 }],
			}).success,
		).toBe(false);
	});

	test("gallery photo caption (gallery-v1)", () => {
		const photo = {
			id: "p1",
			categoryId: "c1",
			url: "/api/gallery/photos/p1",
			contentType: "image/png",
			width: 10,
			height: 10,
			createdAt: "2026-12-06T10:00:00Z",
		};
		expect(galleryPhotoSchema.parse(photo).caption).toBeNull(); // older API
		expect(
			galleryPhotoSchema.parse({ ...photo, caption: "Top-up done" }).caption,
		).toBe("Top-up done");
	});

	test("gallery photo link (gallery-v1)", () => {
		const photo = {
			id: "p1",
			categoryId: "c1",
			url: "/api/gallery/photos/p1",
			contentType: "image/png",
			width: 10,
			height: 10,
			createdAt: "2026-12-06T10:00:00Z",
		};
		expect(galleryPhotoSchema.parse(photo).link).toBeNull(); // older API
		const link = { text: "Order now", url: "https://example.com/shop" };
		expect(galleryPhotoSchema.parse({ ...photo, link }).link).toEqual(link);
		// A link that isn't a web address is dropped, never rendered.
		for (const url of [
			"javascript:alert(1)",
			"/chat",
			"data:text/html,x",
			"https://u:p@example.com",
		]) {
			expect(
				galleryPhotoSchema.parse({ ...photo, link: { text: "x", url } }).link,
			).toBeNull();
		}
	});

	test("gallery photo audience (gallery-v1)", () => {
		const photo = {
			id: "p1",
			categoryId: "c1",
			url: "/api/gallery/photos/p1",
			contentType: "image/png",
			width: 10,
			height: 10,
			createdAt: "2026-12-06T10:00:00Z",
		};
		// Older API and unknown values → everyone.
		expect(galleryPhotoSchema.parse(photo).audience).toBe("all");
		expect(
			galleryPhotoSchema.parse({ ...photo, audience: "vip" }).audience,
		).toBe("all");
		const viewer = {
			id: "u1",
			name: "Alice",
			email: "alice@example.com",
			avatarUrl: null,
		};
		const parsed = galleryPhotoSchema.parse({
			...photo,
			audience: "selected",
			viewers: [viewer],
		});
		expect(parsed.audience).toBe("selected");
		expect(parsed.viewers).toEqual([viewer]);
	});

	test("settings (settings-v1)", () => {
		const s = {
			chatRetentionMonths: 12,
			liveWinsBanner: false,
			updatedAt: "2026-12-06T10:00:00Z",
			updatedBy: { id: "a1", name: "Agent" },
		};
		expect(settingsSchema.parse(s).chatRetentionMonths).toBe(12);
		expect(
			settingsSchema.parse({ ...s, chatRetentionMonths: null })
				.chatRetentionMonths,
		).toBeNull();
		expect(
			settingsSchema.safeParse({ ...s, chatRetentionMonths: 5 }).success,
		).toBe(false);
	});

	test("live wins (live-wins-v1)", () => {
		const win = {
			id: "w1",
			player: "R***a",
			game: "Royal Ace",
			amount: "Rs 5,000",
			createdAt: "2026-12-06T10:00:00Z",
		};
		expect(
			publicLiveWinsSchema.parse({ enabled: true, wins: [win] }).wins,
		).toHaveLength(1);
		expect(
			agentLiveWinSchema.parse({ ...win, createdBy: null }).createdBy,
		).toBeNull();
		expect(liveWinSchema.safeParse({ ...win, player: "" }).success).toBe(false);
		expect(
			liveWinSchema.safeParse({ ...win, amount: "9".repeat(31) }).success,
		).toBe(false);
		expect(
			settingsSchema.safeParse({
				chatRetentionMonths: null,
				updatedAt: null,
				updatedBy: null,
			}).success,
		).toBe(false);
	});

	test("quiet players page", () => {
		const row = {
			id: "u1",
			name: "Alice",
			email: "alice@example.com",
			avatarUrl: null,
			conversationId: "c1",
			lastMessageAt: "2026-11-20T10:00:00Z",
			lastReached: { chat: "2026-12-01T10:00:00Z", email: null },
			emailUnsubscribed: false,
		};
		const page = quietPageSchema.parse({
			customers: [row],
			total: 12,
			nextCursor: "abc",
		});
		expect(page.customers[0]?.conversationId).toBe("c1");
		expect(page.customers[0]?.lastReached.chat).toBe("2026-12-01T10:00:00Z");
		expect(page.total).toBe(12);
		expect(
			quietPageSchema.safeParse({
				customers: [{ ...row, lastMessageAt: "yesterday" }],
				total: 1,
				nextCursor: null,
			}).success,
		).toBe(false);
		expect(
			quietPageSchema.safeParse({ customers: [], total: -1, nextCursor: null })
				.success,
		).toBe(false);
	});

	test("visitor stats (visitors-v1)", () => {
		const client = { customers: 1, messages: 2 };
		const stats = {
			timezone: "Asia/Kathmandu",
			generatedAt: "2026-12-07T10:00:00Z",
			days: 7,
			from: "2026-11-30T18:15:00Z",
			today: { visitors: 1, previousVisitors: 0 },
			visitors: 2,
			previousVisitors: 0,
			newVisitors: 2,
			pageViews: 5,
			daily: [{ date: "2026-12-07", visitors: 1, pageViews: 2 }],
			countries: [
				{ name: "NP", visitors: 1 },
				{ name: null, visitors: 1 },
			],
			devices: [],
			browsers: [],
			systems: [],
			sources: [],
			pages: [{ path: "/", visitors: 2, views: 5 }],
			texting: {
				web: client,
				app: client,
				bothCustomers: 1,
				unknownMessages: 0,
			},
		};
		expect(visitorStatsSchema.parse(stats).countries[1]?.name).toBeNull();
		expect(visitorStatsSchema.safeParse({ ...stats, days: 8 }).success).toBe(
			false,
		);
	});

	test("isWebUrl", () => {
		expect(isWebUrl("https://example.com")).toBe(true);
		expect(isWebUrl("http://example.com/a?b=1")).toBe(true);
		expect(isWebUrl("example.com")).toBe(false);
		expect(isWebUrl("ftp://example.com")).toBe(false);
	});
});

describe("signed-in devices", () => {
	const base = {
		id: "s1",
		createdAt: "2026-12-05T10:00:00Z",
		lastSeenAt: "2026-12-05T11:00:00Z",
		expiresAt: "2027-01-05T10:00:00Z",
		current: false,
	};
	test("parses a list; unknown client degrades to web", () => {
		const { sessions } = deviceSessionsResponseSchema.parse({
			sessions: [
				{ ...base, client: "mobile", deviceName: "Pixel" },
				{ ...base, id: "s2", client: "tv", deviceName: null },
			],
		});
		expect(sessions.map((s) => s.client)).toEqual(["mobile", "web"]);
	});
	test("label: own name, else the kind of client", () => {
		expect(deviceLabel({ client: "mobile", deviceName: "Pixel" })).toBe(
			"Pixel",
		);
		expect(deviceLabel({ client: "mobile", deviceName: null })).toBe(
			"Phone app",
		);
		expect(deviceLabel({ client: "web", deviceName: null })).toBe(
			"Web browser",
		);
	});
});

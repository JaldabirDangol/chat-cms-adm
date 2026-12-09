import { z } from "zod";

/**
 * Zod schemas for the Chat API v1 contract (docs/api/chat-v1.md) and its
 * phase-3 extension (docs/api/agent-v1.md).
 */

export const MAX_MESSAGE_LENGTH = 4000;
/** docs/api/attachments-v1.md */
export const MAX_ATTACHMENTS = 10;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** What the file picker offers; the server sniffs the real type either way. */
export const ATTACHMENT_ACCEPT =
	"image/jpeg,image/png,image/gif,image/webp,application/pdf,text/plain,application/zip,.docx,.xlsx,.zip,.txt,.pdf";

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
	/** avatarUrl is an uploaded picture (profile-v1); false from older APIs. */
	customAvatar: z.boolean().default(false),
});
/** Largest picture the API accepts (profile-v1); the browser sends ~256 px. */
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

export const attachmentSchema = z.object({
	id: z.string(),
	kind: z.enum(["image", "file"]),
	name: z.string(),
	contentType: z.string(),
	size: z.number().int().nonnegative(),
	width: z.number().int().positive().nullable(),
	height: z.number().int().positive().nullable(),
	/** Same-origin, cookie-authorized ("/api/attachments/{id}"). */
	url: z.string().startsWith("/api/attachments/"),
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
	attachments: z.array(attachmentSchema).default([]),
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
		/** Agents only (docs/api/notes-v1.md); always null for customers. */
		nickname: z.string().nullable().default(null),
		/** Agents only: flagged as a scammer. Always false for customers. */
		scamAlert: z.boolean().default(false),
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

export const MAX_NICKNAME_LENGTH = 60;
export const MAX_NOTE_LENGTH = 2000;
export const MAX_SCAM_REASON_LENGTH = 500;

export const scamAlertSchema = z.object({
	reason: z.string().nullable(),
	flaggedAt: timestamp,
	flaggedBy: agentRefSchema.nullable(),
});

export const customerNotesSchema = z.object({
	nickname: z.string().nullable(),
	agentNote: z.string().nullable(),
	agentNoteUpdatedAt: timestamp.nullable(),
	agentNoteUpdatedBy: agentRefSchema.nullable(),
	customerNote: z.string().nullable(),
	customerNoteUpdatedAt: timestamp.nullable(),
	scamAlert: scamAlertSchema.nullable().default(null),
});

const emptyNotes = {
	nickname: null,
	agentNote: null,
	agentNoteUpdatedAt: null,
	agentNoteUpdatedBy: null,
	customerNote: null,
	customerNoteUpdatedAt: null,
	scamAlert: null,
};

/** The customer's own note (GET/POST /api/chat/note). */
export const customerNoteSchema = z.object({
	note: z.string().nullable(),
	updatedAt: timestamp.nullable(),
});
export const notesResponseSchema = z.object({ notes: customerNotesSchema });

/** docs/api/cashout-v1.md */
export const MAX_PAYOUT_TAGS = 5;
export const payoutTagSchema = z.object({
	id: z.string(),
	name: z.string(),
	imageUrl: z.string().nullable(),
	updatedAt: timestamp,
});
export const payoutTagResponseSchema = z.object({ payoutTag: payoutTagSchema });
export const payoutTagsResponseSchema = z.object({
	payoutTags: z.array(payoutTagSchema),
});
export const cashoutSchema = z.object({
	id: z.string(),
	customer: z.object({
		id: z.string(),
		name: z.string(),
		avatarUrl: z.string().nullable(),
		payoutTags: z.array(payoutTagSchema).default([]),
	}),
	conversationId: z.string().nullable(),
	amountCents: z.number().int().positive(),
	note: z.string().nullable(),
	status: z.enum(["pending", "cleared"]),
	createdAt: timestamp,
	createdBy: agentRefSchema.nullable(),
	clearedAt: timestamp.nullable(),
	clearedBy: agentRefSchema.nullable(),
});
export const cashoutResponseSchema = z.object({ cashout: cashoutSchema });
export const cashoutsResponseSchema = z.object({
	cashouts: z.array(cashoutSchema),
	pendingCount: z.number().int().nonnegative(),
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
	notes: customerNotesSchema.default(emptyNotes),
	payoutTags: z.array(payoutTagSchema).default([]),
	cashout: cashoutSchema.nullable().default(null),
});

export const agentSummarySchema = agentRefSchema.extend({
	email: z.string(),
	online: z.boolean(),
});

export const authConfigSchema = z.object({
	google: z.boolean(),
	devLogin: z.boolean(),
	passwordLogin: z.boolean(),
	/** What customers see for every agent (SUPPORT_NAME). */
	supportName: z.string().min(1).default("Lucy Queen Zone"),
});

export const errorBodySchema = z.object({
	error: z.object({ code: z.string(), message: z.string() }),
});

export const userResponseSchema = z.object({ user: userSchema });

/** One signed-in device (docs/api/profile-v1.md, "Signed-in devices"). */
export const deviceSessionSchema = z.object({
	id: z.string(),
	client: z.enum(["web", "mobile"]).catch("web"),
	deviceName: z.string().nullable(),
	createdAt: z.string(),
	lastSeenAt: z.string(),
	expiresAt: z.string(),
	current: z.boolean(),
});
export type DeviceSession = z.infer<typeof deviceSessionSchema>;
export const deviceSessionsResponseSchema = z.object({
	sessions: z.array(deviceSessionSchema),
});

export const pushDeviceResponseSchema = z.object({ enabled: z.boolean() });

/** How a device is named in the list: its own name, else what kind of client it is. */
export function deviceLabel(s: Pick<DeviceSession, "client" | "deviceName">) {
	return s.deviceName ?? (s.client === "mobile" ? "Phone app" : "Web browser");
}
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
export const onlineCustomersSchema = z.object({
	customerIds: z.array(z.string()),
});
export const agentsResponseSchema = z.object({
	agents: z.array(agentSummarySchema),
});

/** docs/api/stats-v1.md */
const count = z.number().int().nonnegative();
export const statsPeriodSchema = z.object({
	from: timestamp,
	customers: count,
	previousCustomers: count,
	newCustomers: count,
	customerMessages: count,
	teamMessages: count,
	waits: count,
	answered: count,
	medianFirstReplySeconds: z.number().nonnegative().nullable(),
});
export const statsSchema = z.object({
	timezone: z.string(),
	generatedAt: timestamp,
	today: statsPeriodSchema,
	week: statsPeriodSchema,
	month: statsPeriodSchema,
	totalCustomers: count,
	waiting: z.object({
		conversations: count,
		oldestSince: timestamp.nullable(),
	}),
	daily: z.array(
		z.object({
			date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
			customers: count,
			messages: count,
		}),
	),
	hourly: z.array(count).length(24),
	agents: z.array(
		agentRefSchema.extend({ messages: count, conversations: count }),
	),
});

/** docs/api/visitors-v1.md */
export const visitorPeriods = [7, 30, 90] as const;
export type VisitorPeriod = (typeof visitorPeriods)[number];
const visitorSlicesSchema = z.array(
	z.object({ name: z.string().nullable(), visitors: count }),
);
const textingClientSchema = z.object({ customers: count, messages: count });
export const visitorStatsSchema = z.object({
	timezone: z.string(),
	generatedAt: timestamp,
	days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
	from: timestamp,
	today: z.object({ visitors: count, previousVisitors: count }),
	visitors: count,
	previousVisitors: count,
	newVisitors: count,
	pageViews: count,
	daily: z.array(
		z.object({
			date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
			visitors: count,
			pageViews: count,
		}),
	),
	countries: visitorSlicesSchema,
	devices: visitorSlicesSchema,
	browsers: visitorSlicesSchema,
	systems: visitorSlicesSchema,
	sources: visitorSlicesSchema,
	pages: z.array(z.object({ path: z.string(), visitors: count, views: count })),
	texting: z.object({
		web: textingClientSchema,
		app: textingClientSchema,
		bothCustomers: count,
		unknownMessages: count,
	}),
});
export type VisitorStats = z.infer<typeof visitorStatsSchema>;

/** A customer in the agents' picker (docs/api/agent-v1.md). */
export const customerSummarySchema = z.object({
	id: z.string(),
	name: z.string(),
	email: z.string(),
	avatarUrl: z.string().nullable(),
});
export type CustomerSummary = z.infer<typeof customerSummarySchema>;
export const customerSearchResponseSchema = z.object({
	customers: z.array(customerSummarySchema),
});

/** Quiet players: docs/api/agent-v1.md. */
export const quietDayChoices = [7, 15, 30, 60, 90] as const;
export type QuietDays = (typeof quietDayChoices)[number];
export const quietCustomerSchema = customerSummarySchema.extend({
	conversationId: z.string(),
	lastMessageAt: timestamp,
	lastReached: z.object({
		chat: timestamp.nullable(),
		email: timestamp.nullable(),
	}),
	emailUnsubscribed: z.boolean(),
});
export type QuietCustomer = z.infer<typeof quietCustomerSchema>;
export const quietPageSchema = z.object({
	customers: z.array(quietCustomerSchema),
	total: z.number().int().nonnegative(),
	nextCursor: z.string().nullable(),
});
export type QuietPage = z.infer<typeof quietPageSchema>;

/** Messaging quiet players: docs/api/outreach-v1.md. */
export const outreachChannels = ["chat", "email"] as const;
export type OutreachChannel = (typeof outreachChannels)[number];
export const outreachConfigSchema = z.object({
	email: z.boolean(),
	minQuietDays: z.number().int().positive(),
	cooldownDays: z.number().int().nonnegative(),
	maxRecipients: z.number().int().positive(),
});
export type OutreachConfig = z.infer<typeof outreachConfigSchema>;
export const outreachSkipReasons = [
	"not_found",
	"not_quiet",
	"reached_recently",
	"unsubscribed",
] as const;
export type OutreachSkipReason = (typeof outreachSkipReasons)[number];
export const outreachResultSchema = z.object({
	customerId: z.string(),
	status: z.enum(["sent", "queued", "skipped"]),
	reason: z.enum(outreachSkipReasons).nullable(),
});
export type OutreachResult = z.infer<typeof outreachResultSchema>;
export const outreachResultsSchema = z.object({
	results: z.array(outreachResultSchema),
});
export type OutreachInput = {
	channel: OutreachChannel;
	customerIds: string[];
	subject: string | null;
	body: string;
};
export const messageTemplateSchema = z.object({
	id: z.string(),
	title: z.string(),
	subject: z.string().nullable(),
	body: z.string(),
	updatedAt: timestamp,
});
export type MessageTemplate = z.infer<typeof messageTemplateSchema>;
export const messageTemplatesResponseSchema = z.object({
	templates: z.array(messageTemplateSchema),
});
export const messageTemplateResponseSchema = z.object({
	template: messageTemplateSchema,
});
export type MessageTemplateInput = {
	title: string;
	subject: string | null;
	body: string;
};

/** docs/api/settings-v1.md */
export const chatRetentionChoices = [3, 6, 12, 24] as const;
export const settingsSchema = z.object({
	chatRetentionMonths: z
		.union([z.literal(3), z.literal(6), z.literal(12), z.literal(24)])
		.nullable(),
	liveWinsBanner: z.boolean(),
	updatedAt: timestamp.nullable(),
	updatedBy: z.object({ id: z.string(), name: z.string() }).nullable(),
});
export type Settings = z.infer<typeof settingsSchema>;
export const settingsResponseSchema = z.object({ settings: settingsSchema });

/** docs/api/live-wins-v1.md */
export const LIVE_WIN_LIMITS = { player: 40, game: 60, amount: 30 } as const;
export const liveWinSchema = z.object({
	id: z.string(),
	player: z.string().min(1).max(LIVE_WIN_LIMITS.player),
	game: z.string().min(1).max(LIVE_WIN_LIMITS.game),
	amount: z.string().min(1).max(LIVE_WIN_LIMITS.amount),
	createdAt: timestamp,
	/** The linked customer's picture; only with a session. */
	avatarUrl: z.string().nullable().default(null),
});
export type LiveWin = z.infer<typeof liveWinSchema>;
export const agentLiveWinSchema = liveWinSchema.extend({
	createdBy: z.object({ id: z.string(), name: z.string() }).nullable(),
});
export type AgentLiveWin = z.infer<typeof agentLiveWinSchema>;
export type LiveWinInput = Pick<LiveWin, "player" | "game" | "amount">;
export const publicLiveWinsSchema = z.object({
	enabled: z.boolean(),
	wins: z.array(liveWinSchema),
});
export type PublicLiveWins = z.infer<typeof publicLiveWinsSchema>;
export const agentLiveWinsResponseSchema = z.object({
	wins: z.array(agentLiveWinSchema),
});
export const agentLiveWinResponseSchema = z.object({ win: agentLiveWinSchema });

/** docs/api/gallery-v1.md */
export const GALLERY_CATEGORY_MAX = 40;
export const GALLERY_ACCEPT = "image/jpeg,image/png,image/gif,image/webp";
export const galleryCategorySchema = z.object({
	id: z.string(),
	name: z.string().min(1).max(GALLERY_CATEGORY_MAX),
	photoCount: count,
});
/** An absolute http(s) address (gallery links). */
export function isWebUrl(value: string): boolean {
	try {
		const u = new URL(value);
		return (
			(u.protocol === "https:" || u.protocol === "http:") &&
			u.host !== "" &&
			!u.username &&
			!u.password
		);
	} catch {
		return false;
	}
}
export const galleryLinkSchema = z.object({
	text: z.string().min(1),
	url: z.string().refine(isWebUrl),
});
export type GalleryLink = z.infer<typeof galleryLinkSchema>;
export const galleryPhotoSchema = z.object({
	id: z.string(),
	categoryId: z.string(),
	url: z.string().startsWith("/api/gallery/photos/"),
	contentType: z.string(),
	width: z.number().int().positive().nullable(),
	height: z.number().int().positive().nullable(),
	/** Optional text under the photo (≤ MAX_GALLERY_CAPTION). */
	caption: z.string().nullable().default(null),
	/** Optional link: text shown, url it opens. Only http(s) is ever rendered as a link. */
	link: galleryLinkSchema.nullable().default(null).catch(null),
	/** Who sees it: all customers, or only the listed ones (older API → all). */
	audience: z.enum(["all", "selected"]).default("all").catch("all"),
	/** Agents only: the customers a "selected" photo is shown to. */
	viewers: z.array(customerSummarySchema).optional(),
	createdAt: timestamp,
});
export const MAX_GALLERY_CAPTION = 500;
export const MAX_GALLERY_VIEWERS = 200;
export const MAX_GALLERY_LINK_TEXT = 60;
export const MAX_GALLERY_LINK_URL = 2048;
export const galleryCategoriesResponseSchema = z.object({
	categories: z.array(galleryCategorySchema),
});
export const galleryCategoryResponseSchema = z.object({
	category: galleryCategorySchema,
});
export const galleryPhotoResponseSchema = z.object({
	photo: galleryPhotoSchema,
});
export const galleryPhotoPageSchema = z.object({
	photos: z.array(galleryPhotoSchema),
	nextCursor: z.string().nullable(),
});

export const inboxViews = ["all", "unread", "unassigned", "mine"] as const;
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
		type: z.literal("customer.updated"),
		customerId: z.string(),
	}),
	/** To agents: the customer deleted their account (profile-v1.md). */
	z.object({
		type: z.literal("conversation.deleted"),
		conversationId: z.string(),
	}),
	z.object({
		type: z.literal("customer.presence"),
		customerId: z.string(),
		online: z.boolean(),
	}),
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

export const attachmentResponseSchema = z.object({
	attachment: attachmentSchema,
});

/** Body may be empty only when the message carries attachments (server rule). */
export const sendMessageInputSchema = z
	.object({
		body: z
			.string()
			.trim()
			.max(
				MAX_MESSAGE_LENGTH,
				`Messages can be up to ${MAX_MESSAGE_LENGTH} characters.`,
			),
		clientId: z.uuid(),
		attachmentIds: z
			.array(z.uuid())
			.max(
				MAX_ATTACHMENTS,
				`You can send up to ${MAX_ATTACHMENTS} files at once.`,
			)
			.optional(),
	})
	.refine((v) => v.body.length > 0 || (v.attachmentIds?.length ?? 0) > 0, {
		message: "Write a message first.",
		path: ["body"],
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
export type Attachment = z.infer<typeof attachmentSchema>;
export type CustomerNotes = z.infer<typeof customerNotesSchema>;
export type CustomerNote = z.infer<typeof customerNoteSchema>;
export type ScamAlert = z.infer<typeof scamAlertSchema>;
export type Conversation = z.infer<typeof conversationSchema>;
export type ConversationStatus = z.infer<typeof conversationStatusSchema>;
export type AgentRef = z.infer<typeof agentRefSchema>;
export type AgentSummary = z.infer<typeof agentSummarySchema>;
export type PayoutTag = z.infer<typeof payoutTagSchema>;
export type Cashout = z.infer<typeof cashoutSchema>;
export type CashoutList = z.infer<typeof cashoutsResponseSchema>;
export type CustomerProfile = z.infer<typeof customerProfileSchema>;
export type ConversationPage = z.infer<typeof conversationPageSchema>;
export type InboxCounts = z.infer<typeof inboxCountsSchema>;
export type Stats = z.infer<typeof statsSchema>;
export type GalleryCategory = z.infer<typeof galleryCategorySchema>;
export type GalleryPhoto = z.infer<typeof galleryPhotoSchema>;
export type GalleryAudience = GalleryPhoto["audience"];
export type GalleryPhotoPage = z.infer<typeof galleryPhotoPageSchema>;
export type StatsPeriod = z.infer<typeof statsPeriodSchema>;
export type InboxView = z.infer<typeof inboxViewSchema>;
export type ChatStatus = z.infer<typeof chatStatusSchema>;
export type AuthConfig = z.infer<typeof authConfigSchema>;
export type MessagePage = z.infer<typeof messagePageSchema>;
export type SocketEvent = z.infer<typeof socketEventSchema>;
export type TypingEvent = Extract<SocketEvent, { type: "typing" }>;
export type SendMessageInput = z.infer<typeof sendMessageInputSchema>;
export type DevLoginInput = z.infer<typeof devLoginInputSchema>;
export type PasswordLoginInput = z.infer<typeof passwordLoginInputSchema>;

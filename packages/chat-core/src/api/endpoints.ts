import type { z } from "zod";
import {
	abortError,
	apiUrl,
	appendFile,
	getPlatform,
	type UploadFile,
} from "../platform";
import { ApiError, apiFetch, apiFetchBlob, isApiError } from "./client";
import {
	type AgentLiveWin,
	type Cashout,
	type CashoutList,
	cashoutResponseSchema,
	cashoutsResponseSchema,
	type PayoutTag,
	payoutTagResponseSchema,
	payoutTagsResponseSchema,
	type AgentSummary,
	type Attachment,
	type AuthConfig,
	agentLiveWinResponseSchema,
	agentLiveWinsResponseSchema,
	agentsResponseSchema,
	attachmentResponseSchema,
	authConfigSchema,
	type ChatStatus,
	type Conversation,
	type ConversationPage,
	type CustomerNote,
	type CustomerNotes,
	type CustomerProfile,
	type CustomerSummary,
	chatStatusSchema,
	conversationPageSchema,
	conversationResponseSchema,
	customerNoteSchema,
	customerResponseSchema,
	customerSearchResponseSchema,
	type DeviceSession,
	type DevLoginInput,
	deviceSessionsResponseSchema,
	errorBodySchema,
	type GalleryAudience,
	type GalleryCategory,
	type GalleryLink,
	type GalleryPhoto,
	type GalleryPhotoPage,
	galleryCategoriesResponseSchema,
	galleryCategoryResponseSchema,
	galleryPhotoPageSchema,
	galleryPhotoResponseSchema,
	type InboxCounts,
	type InboxView,
	inboxCountsSchema,
	type LiveWinInput,
	type Message,
	type MessagePage,
	type MessageTemplate,
	type MessageTemplateInput,
	messagePageSchema,
	messageResponseSchema,
	messageTemplateResponseSchema,
	messageTemplatesResponseSchema,
	notesResponseSchema,
	type OutreachConfig,
	type OutreachInput,
	type OutreachResult,
	onlineCustomersSchema,
	outreachConfigSchema,
	outreachResultsSchema,
	type PasswordLoginInput,
	type PublicLiveWins,
	publicLiveWinsSchema,
	pushDeviceResponseSchema,
	type QuietDays,
	type QuietPage,
	quietPageSchema,
	type SendMessageInput,
	type Settings,
	type Stats,
	settingsResponseSchema,
	statsSchema,
	type User,
	userResponseSchema,
	type VisitorPeriod,
	type VisitorStats,
	visitorStatsSchema,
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

/** Replace the signed-in user's picture (docs/api/profile-v1.md). */
export async function uploadAvatar(
	file: UploadFile,
	name: string,
	options: UploadOptions = {},
): Promise<User> {
	const form = new FormData();
	appendFile(form, "file", file, name);
	const { user } = await uploadForm(
		"/api/me/avatar",
		form,
		userResponseSchema,
		options,
	);
	return user;
}

/** Back to the Google picture (or initials). */
export async function removeAvatar(): Promise<User> {
	const { user } = await apiFetch("/api/me/avatar/delete", userResponseSchema, {
		method: "POST",
	});
	return user;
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

/** The signed-in user's active sessions, most recently used first (profile-v1.md). */
export async function listMySessions(
	signal?: AbortSignal,
): Promise<DeviceSession[]> {
	const { sessions } = await apiFetch(
		"/api/me/sessions",
		deviceSessionsResponseSchema,
		{ signal },
	);
	return sessions;
}

/** Sign one of the user's sessions out (its sockets close too). */
export function revokeSession(id: string): Promise<void> {
	return apiFetch(
		`/api/me/sessions/${encodeURIComponent(id)}/revoke`,
		undefined,
		{
			method: "POST",
		},
	);
}

/**
 * Let the server push to this phone (apps only; docs/api/push-v1.md). False: push isn't set
 * up on the server.
 */
export async function registerPushDevice(
	token: string,
	sound: boolean,
): Promise<boolean> {
	const { enabled } = await apiFetch(
		"/api/me/push-device",
		pushDeviceResponseSchema,
		{ method: "POST", body: { token, sound } },
	);
	return enabled;
}

export function unregisterPushDevice(): Promise<void> {
	return apiFetch("/api/me/push-device/delete", undefined, { method: "POST" });
}

/** Delete the signed-in customer's account and everything in it (profile-v1.md). */
export function deleteAccount(): Promise<void> {
	return apiFetch("/api/me/delete", undefined, {
		method: "POST",
		body: { confirm: true },
	});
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

// --- Attachments ------------------------------------------------------------

type UploadOptions = {
	onProgress?: (fraction: number) => void;
	signal?: AbortSignal;
};

/**
 * POST multipart form data with XMLHttpRequest (for upload progress). Resolves
 * with the response validated by schema; rejects with ApiError like apiFetch.
 */
function uploadForm<T>(
	path: string,
	form: FormData,
	schema: z.ZodType<T>,
	{ onProgress, signal }: UploadOptions = {},
): Promise<T> {
	return new Promise((resolve, reject) => {
		const platform = getPlatform();
		const xhr = new XMLHttpRequest();
		xhr.open("POST", apiUrl(path));
		xhr.withCredentials = platform.credentials !== "omit";
		xhr.setRequestHeader("Accept", "application/json");
		for (const [name, value] of Object.entries(platform.authHeaders())) {
			xhr.setRequestHeader(name, value);
		}
		xhr.responseType = "text";
		xhr.upload.onprogress = (e) => {
			if (e.lengthComputable && e.total > 0) onProgress?.(e.loaded / e.total);
		};
		xhr.onerror = () =>
			reject(new ApiError(0, "network", "Could not reach the chat service."));
		xhr.onabort = () => reject(abortError());
		xhr.onload = () => {
			let json: unknown = null;
			try {
				json = JSON.parse(xhr.responseText);
			} catch {
				// handled below
			}
			if (xhr.status >= 200 && xhr.status < 300) {
				const parsed = schema.safeParse(json);
				if (parsed.success) resolve(parsed.data);
				else
					reject(
						new ApiError(
							xhr.status,
							"invalid_response",
							"Unexpected response.",
						),
					);
				return;
			}
			const err = errorBodySchema.safeParse(json);
			if (err.success) {
				reject(
					new ApiError(xhr.status, err.data.error.code, err.data.error.message),
				);
			} else if (xhr.status === 413) {
				reject(new ApiError(413, "validation", "This file is too large."));
			} else {
				reject(
					new ApiError(
						xhr.status,
						xhr.status >= 500 ? "network" : "bad_request",
						xhr.statusText || "Upload failed.",
					),
				);
			}
		};
		if (signal) {
			if (signal.aborted) {
				reject(abortError());
				return;
			}
			signal.addEventListener("abort", () => xhr.abort(), { once: true });
		}
		xhr.send(form);
	});
}

/**
 * Upload one file (POST /api/attachments, multipart) with progress for the
 * composer. Rejects with ApiError like apiFetch.
 */
export async function uploadAttachment(
	file: UploadFile,
	name: string,
	options: UploadOptions = {},
): Promise<Attachment> {
	const form = new FormData();
	appendFile(form, "file", file, name);
	const { attachment } = await uploadForm(
		"/api/attachments",
		form,
		attachmentResponseSchema,
		options,
	);
	return attachment;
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
	action: "assign",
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

/** Set a customer's nickname and/or team note (agents). Omitted keys are unchanged; null clears. */
export async function setCustomerNotes(
	customerId: string,
	patch: { nickname?: string | null; agentNote?: string | null },
): Promise<CustomerNotes> {
	const { notes } = await apiFetch(
		`/api/agent/customers/${encodeURIComponent(customerId)}/notes`,
		notesResponseSchema,
		{ method: "POST", body: patch },
	);
	return notes;
}

/** Flag or unflag a customer as a scammer (agents). */
export async function setScamAlert(
	customerId: string,
	flagged: boolean,
	reason?: string | null,
): Promise<CustomerNotes> {
	const { notes } = await apiFetch(
		`/api/agent/customers/${encodeURIComponent(customerId)}/scam`,
		notesResponseSchema,
		{ method: "POST", body: { flagged, reason: reason ?? null } },
	);
	return notes;
}

/** The signed-in customer's own note (visible to the team). */
export function getMyNote(signal?: AbortSignal): Promise<CustomerNote> {
	return apiFetch("/api/chat/note", customerNoteSchema, { signal });
}

export function setMyNote(note: string | null): Promise<CustomerNote> {
	return apiFetch("/api/chat/note", customerNoteSchema, {
		method: "POST",
		body: { note },
	});
}

/** Customers with a live socket right now (agents). */
export async function listOnlineCustomers(
	signal?: AbortSignal,
): Promise<string[]> {
	const { customerIds } = await apiFetch(
		"/api/agent/customers/online",
		onlineCustomersSchema,
		{ signal },
	);
	return customerIds;
}

export async function listAgents(
	signal?: AbortSignal,
): Promise<AgentSummary[]> {
	const { agents } = await apiFetch("/api/agent/agents", agentsResponseSchema, {
		signal,
	});
	return agents;
}

/** Dashboard numbers in the viewer's time zone (docs/api/stats-v1.md). */
export function getStats(tz: string, signal?: AbortSignal): Promise<Stats> {
	return apiFetch(
		`/api/agent/stats?${new URLSearchParams({ tz })}`,
		statsSchema,
		{ signal },
	);
}

/** Website visitors and what customers text from (docs/api/visitors-v1.md). */
export function getVisitorStats(
	tz: string,
	days: VisitorPeriod,
	signal?: AbortSignal,
): Promise<VisitorStats> {
	return apiFetch(
		`/api/agent/visitors?${new URLSearchParams({ tz, days: String(days) })}`,
		visitorStatsSchema,
		{ signal },
	);
}

// --- Customer picker, settings (agent-v1.md, settings-v1.md) ---------------

/** Customers whose name or email contains q; newest first when q is empty. */
export async function searchCustomers(
	q: string,
	signal?: AbortSignal,
): Promise<CustomerSummary[]> {
	const params = new URLSearchParams({ q, limit: "20" });
	const { customers } = await apiFetch(
		`/api/agent/customers?${params}`,
		customerSearchResponseSchema,
		{ signal },
	);
	return customers;
}

/** Players whose own last message is older than `days` days, most recently quiet first. */
export function listQuietCustomers(
	{
		days,
		cursor,
		limit = 30,
	}: { days: QuietDays; cursor?: string | null; limit?: number },
	signal?: AbortSignal,
): Promise<QuietPage> {
	const params = new URLSearchParams({
		days: String(days),
		limit: String(limit),
	});
	if (cursor) params.set("cursor", cursor);
	return apiFetch(`/api/agent/customers/quiet?${params}`, quietPageSchema, {
		signal,
	});
}

export async function getSettings(signal?: AbortSignal): Promise<Settings> {
	const { settings } = await apiFetch(
		"/api/agent/settings",
		settingsResponseSchema,
		{ signal },
	);
	return settings;
}

/** Delete chat history older than `months` (null = keep forever). */
export async function setChatRetention(
	months: Settings["chatRetentionMonths"],
): Promise<Settings> {
	const { settings } = await apiFetch(
		"/api/agent/settings/chat-retention",
		settingsResponseSchema,
		{ method: "POST", body: { months } },
	);
	return settings;
}

/** Show or hide the website's live wins banner (docs/api/live-wins-v1.md). */
export async function setLiveWinsBanner(enabled: boolean): Promise<Settings> {
	const { settings } = await apiFetch(
		"/api/agent/settings/live-wins-banner",
		settingsResponseSchema,
		{ method: "POST", body: { enabled } },
	);
	return settings;
}

// --- Live wins (docs/api/live-wins-v1.md) -----------------------------------

/** Public: whether the banner is on and the newest wins. */
export function getPublicLiveWins(
	signal?: AbortSignal,
): Promise<PublicLiveWins> {
	return apiFetch("/api/live-wins", publicLiveWinsSchema, { signal });
}

export async function listLiveWins(
	signal?: AbortSignal,
): Promise<AgentLiveWin[]> {
	const { wins } = await apiFetch(
		"/api/agent/live-wins",
		agentLiveWinsResponseSchema,
		{ signal },
	);
	return wins;
}

/** `customerId`: the customer picked from the suggestions, if any. */
export async function createLiveWin(
	input: LiveWinInput & { customerId: string | null },
): Promise<AgentLiveWin> {
	const { win } = await apiFetch(
		"/api/agent/live-wins",
		agentLiveWinResponseSchema,
		{ method: "POST", body: input },
	);
	return win;
}

export function deleteLiveWin(id: string): Promise<void> {
	return apiFetch(
		`/api/agent/live-wins/${encodeURIComponent(id)}/delete`,
		undefined,
		{ method: "POST" },
	);
}

// --- Gallery (docs/api/gallery-v1.md) ---------------------------------------

/** Public: categories in the team's order. */
export async function getGallery(
	signal?: AbortSignal,
): Promise<GalleryCategory[]> {
	const { categories } = await apiFetch(
		"/api/gallery",
		galleryCategoriesResponseSchema,
		{ signal },
	);
	return categories;
}

/** Public: one page of photos, newest first; all categories without categoryId. */
export function listGalleryPhotos(
	{
		categoryId,
		cursor,
		limit = 30,
	}: { categoryId?: string | null; cursor?: string | null; limit?: number },
	signal?: AbortSignal,
): Promise<GalleryPhotoPage> {
	const params = new URLSearchParams({ limit: String(limit) });
	if (categoryId) params.set("category", categoryId);
	if (cursor) params.set("cursor", cursor);
	return apiFetch(`/api/gallery/photos?${params}`, galleryPhotoPageSchema, {
		signal,
	});
}

const galleryBase = "/api/agent/gallery";

export async function createGalleryCategory(
	name: string,
): Promise<GalleryCategory> {
	const { category } = await apiFetch(
		`${galleryBase}/categories`,
		galleryCategoryResponseSchema,
		{ method: "POST", body: { name } },
	);
	return category;
}

export async function renameGalleryCategory(
	id: string,
	name: string,
): Promise<GalleryCategory> {
	const { category } = await apiFetch(
		`${galleryBase}/categories/${encodeURIComponent(id)}`,
		galleryCategoryResponseSchema,
		{ method: "POST", body: { name } },
	);
	return category;
}

export function reorderGalleryCategories(ids: string[]): Promise<void> {
	return apiFetch(`${galleryBase}/categories/order`, undefined, {
		method: "POST",
		body: { ids },
	});
}

export function deleteGalleryCategory(id: string): Promise<void> {
	return apiFetch(
		`${galleryBase}/categories/${encodeURIComponent(id)}/delete`,
		undefined,
		{ method: "POST" },
	);
}

/** Upload one photo into a category, with progress. */
export async function uploadGalleryPhoto(
	categoryId: string,
	file: UploadFile,
	name: string,
	options: UploadOptions = {},
): Promise<GalleryPhoto> {
	const form = new FormData();
	form.append("category", categoryId); // must come before the file
	appendFile(form, "file", file, name);
	const { photo } = await uploadForm(
		`${galleryBase}/photos`,
		form,
		galleryPhotoResponseSchema,
		options,
	);
	return photo;
}

export async function moveGalleryPhoto(
	id: string,
	categoryId: string,
): Promise<GalleryPhoto> {
	const { photo } = await apiFetch(
		`${galleryBase}/photos/${encodeURIComponent(id)}/move`,
		galleryPhotoResponseSchema,
		{ method: "POST", body: { categoryId } },
	);
	return photo;
}

/** Show a photo to all customers, or only to the listed customer ids. */
export async function setGalleryAudience(
	id: string,
	audience: GalleryAudience,
	customerIds: string[] = [],
): Promise<GalleryPhoto> {
	const { photo } = await apiFetch(
		`${galleryBase}/photos/${encodeURIComponent(id)}/audience`,
		galleryPhotoResponseSchema,
		{
			method: "POST",
			body: audience === "all" ? { audience } : { audience, customerIds },
		},
	);
	return photo;
}

/** Set or remove (null / blank) a photo's text. */
export async function setGalleryCaption(
	id: string,
	caption: string | null,
): Promise<GalleryPhoto> {
	const { photo } = await apiFetch(
		`${galleryBase}/photos/${encodeURIComponent(id)}/caption`,
		galleryPhotoResponseSchema,
		{ method: "POST", body: { caption } },
	);
	return photo;
}

/** Set or remove (null) a photo's link. */
export async function setGalleryLink(
	id: string,
	link: GalleryLink | null,
): Promise<GalleryPhoto> {
	const { photo } = await apiFetch(
		`${galleryBase}/photos/${encodeURIComponent(id)}/link`,
		galleryPhotoResponseSchema,
		{ method: "POST", body: { link } },
	);
	return photo;
}

export function deleteGalleryPhoto(id: string): Promise<void> {
	return apiFetch(
		`${galleryBase}/photos/${encodeURIComponent(id)}/delete`,
		undefined,
		{ method: "POST" },
	);
}

// --- Outreach to quiet players (docs/api/outreach-v1.md) --------------------

export function getOutreachConfig(
	signal?: AbortSignal,
): Promise<OutreachConfig> {
	return apiFetch("/api/agent/outreach/config", outreachConfigSchema, {
		signal,
	});
}

export async function sendOutreach(
	input: OutreachInput,
): Promise<OutreachResult[]> {
	const { results } = await apiFetch(
		"/api/agent/outreach",
		outreachResultsSchema,
		{
			method: "POST",
			body: {
				channel: input.channel,
				customerIds: input.customerIds,
				body: input.body,
				...(input.channel === "email" ? { subject: input.subject } : {}),
			},
		},
	);
	return results;
}

export async function listMessageTemplates(
	signal?: AbortSignal,
): Promise<MessageTemplate[]> {
	const { templates } = await apiFetch(
		"/api/agent/outreach/templates",
		messageTemplatesResponseSchema,
		{ signal },
	);
	return templates;
}

export async function createMessageTemplate(
	input: MessageTemplateInput,
): Promise<MessageTemplate> {
	const { template } = await apiFetch(
		"/api/agent/outreach/templates",
		messageTemplateResponseSchema,
		{ method: "POST", body: input },
	);
	return template;
}

export async function updateMessageTemplate(
	id: string,
	input: MessageTemplateInput,
): Promise<MessageTemplate> {
	const { template } = await apiFetch(
		`/api/agent/outreach/templates/${encodeURIComponent(id)}`,
		messageTemplateResponseSchema,
		{ method: "POST", body: input },
	);
	return template;
}

export function deleteMessageTemplate(id: string): Promise<void> {
	return apiFetch(
		`/api/agent/outreach/templates/${encodeURIComponent(id)}/delete`,
		undefined,
		{ method: "POST" },
	);
}

// --- Export (docs/api/export-v1.md) -----------------------------------------

/** The customer list as a CSV file. */
export function downloadCustomersCsv(
	tz: string,
	signal?: AbortSignal,
): Promise<Blob> {
	return apiFetchBlob(
		`/api/agent/export/customers.csv?${new URLSearchParams({ tz })}`,
		signal,
	);
}

/** The signed-in player's payout tags, oldest first (docs/api/cashout-v1.md). */
export async function listPayoutTags(signal?: AbortSignal): Promise<PayoutTag[]> {
	const { payoutTags } = await apiFetch(
		"/api/me/payout-tags",
		payoutTagsResponseSchema,
		{ signal },
	);
	return payoutTags;
}

export type PayoutTagInput = {
	name: string;
	/** Replaces the picture. */
	image?: UploadFile;
	imageName?: string;
	/** Drops the picture (updates only). */
	removeImage?: boolean;
};

async function postTag(
	path: string,
	input: PayoutTagInput,
	options: UploadOptions,
): Promise<PayoutTag> {
	const form = new FormData();
	form.append("name", input.name);
	if (input.removeImage) form.append("removeImage", "true");
	if (input.image) {
		appendFile(form, "file", input.image, input.imageName ?? "tag.jpg");
	}
	const { payoutTag } = await uploadForm(
		path,
		form,
		payoutTagResponseSchema,
		options,
	);
	return payoutTag;
}

export function addPayoutTag(
	input: PayoutTagInput,
	options: UploadOptions = {},
): Promise<PayoutTag> {
	return postTag("/api/me/payout-tags", input, options);
}

export function updatePayoutTag(
	id: string,
	input: PayoutTagInput,
	options: UploadOptions = {},
): Promise<PayoutTag> {
	return postTag(
		`/api/me/payout-tags/${encodeURIComponent(id)}`,
		input,
		options,
	);
}

export function deletePayoutTag(id: string): Promise<void> {
	return apiFetch(
		`/api/me/payout-tags/${encodeURIComponent(id)}/delete`,
		undefined,
		{ method: "POST" },
	);
}

/** Agents: pending cashouts (oldest first) or the last cleared ones. */
export function listCashouts(
	status: "pending" | "cleared",
	signal?: AbortSignal,
): Promise<CashoutList> {
	return apiFetch(
		`/api/agent/cashouts?status=${status}`,
		cashoutsResponseSchema,
		{ signal },
	);
}

export async function createCashout(input: {
	customerId: string;
	amountCents: number;
	note?: string;
}): Promise<Cashout> {
	const { cashout } = await apiFetch(
		"/api/agent/cashouts",
		cashoutResponseSchema,
		{ method: "POST", body: input },
	);
	return cashout;
}

export async function clearCashout(id: string): Promise<Cashout> {
	const { cashout } = await apiFetch(
		`/api/agent/cashouts/${encodeURIComponent(id)}/clear`,
		cashoutResponseSchema,
		{ method: "POST" },
	);
	return cashout;
}

/**
 * Query keys and options of the team app: the same as the web inbox's
 * (apps/admin/src/lib/inboxQueries.ts), so both behave alike. Candidate for chat-core.
 */
import {
	getAgentConversation,
	getCustomer,
	getGallery,
	getInboxCounts,
	getStats,
	getVisitorStats,
	listAgents,
	listCashouts,
	listGalleryPhotos,
	listInbox,
	listOnlineCustomers,
} from "@lqz/chat-core/api/endpoints";
import type { InboxView, VisitorPeriod } from "@lqz/chat-core/api/schemas";
import {
	infiniteQueryOptions,
	keepPreviousData,
	queryOptions,
} from "@tanstack/react-query";

/** All agent-side caches live under ["inbox", agentId] so sign-out drops them at once. */
export const inboxKeys = {
	all: ["inbox"] as const,
	root: (uid: string) => ["inbox", uid] as const,
	lists: (uid: string) => ["inbox", uid, "list"] as const,
	list: (uid: string, view: InboxView, q: string) =>
		["inbox", uid, "list", view, q] as const,
	counts: (uid: string) => ["inbox", uid, "counts"] as const,
	conversations: (uid: string) => ["inbox", uid, "conversation"] as const,
	conversation: (uid: string, id: string) =>
		["inbox", uid, "conversation", id] as const,
	threads: (uid: string) => ["inbox", uid, "thread"] as const,
	thread: (uid: string, id: string) => ["inbox", uid, "thread", id] as const,
	customer: (uid: string, customerId: string) =>
		["inbox", uid, "customer", customerId] as const,
	agents: (uid: string) => ["inbox", uid, "agents"] as const,
	stats: (uid: string, tz: string) => ["inbox", uid, "stats", tz] as const,
	visitors: (uid: string, tz: string, days: number) =>
		["inbox", uid, "visitors", tz, days] as const,
	gallery: (uid: string) => ["inbox", uid, "gallery"] as const,
	galleryCategories: (uid: string) =>
		["inbox", uid, "gallery", "categories"] as const,
	galleryPhotos: (uid: string, categoryId: string) =>
		["inbox", uid, "gallery", "photos", categoryId] as const,
	onlineCustomers: (uid: string) => ["inbox", uid, "online"] as const,
	customerSearch: (uid: string, q: string) =>
		["inbox", uid, "customer-search", q] as const,
	settings: (uid: string) => ["inbox", uid, "settings"] as const,
	liveWins: (uid: string) => ["inbox", uid, "live-wins"] as const,
	quiet: (uid: string, days: number) => ["inbox", uid, "quiet", days] as const,
	quietAll: (uid: string) => ["inbox", uid, "quiet"] as const,
	outreachConfig: (uid: string) => ["inbox", uid, "outreach-config"] as const,
	templates: (uid: string) => ["inbox", uid, "templates"] as const,
	gameNames: (uid: string) => ["inbox", uid, "game-names"] as const,
	cashouts: (uid: string, status: "pending" | "cleared") =>
		["inbox", uid, "cashouts", status] as const,
	cashoutsAll: (uid: string) => ["inbox", uid, "cashouts"] as const,
	devices: (uid: string) => ["inbox", uid, "devices"] as const,
};

export const PAGE_SIZE = 30;

export const listQuery = (uid: string, view: InboxView, q: string) =>
	infiniteQueryOptions({
		queryKey: inboxKeys.list(uid, view, q),
		queryFn: ({ pageParam, signal }) =>
			listInbox({ view, q, cursor: pageParam, limit: PAGE_SIZE }, signal),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.nextCursor,
		// Kept current by realtime events; refetched on every reconnect.
		staleTime: 60_000,
	});

export const countsQuery = (uid: string) =>
	queryOptions({
		queryKey: inboxKeys.counts(uid),
		queryFn: ({ signal }) => getInboxCounts(signal),
		staleTime: 60_000,
	});

export const conversationQuery = (uid: string, id: string) =>
	queryOptions({
		queryKey: inboxKeys.conversation(uid, id),
		queryFn: ({ signal }) => getAgentConversation(id, signal),
		staleTime: 60_000,
	});

export const customerQuery = (uid: string, customerId: string) =>
	queryOptions({
		queryKey: inboxKeys.customer(uid, customerId),
		queryFn: ({ signal }) => getCustomer(customerId, signal),
		staleTime: 60_000,
	});

export const agentsQuery = (uid: string) =>
	queryOptions({
		queryKey: inboxKeys.agents(uid),
		queryFn: ({ signal }) => listAgents(signal),
		staleTime: 5 * 60_000,
	});

/** Customer ids with a live socket; kept current by `customer.presence`, refetched on reconnect. */
export const onlineCustomersQuery = (uid: string) =>
	queryOptions({
		queryKey: inboxKeys.onlineCustomers(uid),
		queryFn: ({ signal }) => listOnlineCustomers(signal),
		staleTime: Number.POSITIVE_INFINITY,
	});

/** Dashboard numbers: computed on read, so polled while the tab is visible. */
export const statsQuery = (uid: string, tz: string) =>
	queryOptions({
		queryKey: inboxKeys.stats(uid, tz),
		queryFn: ({ signal }) => getStats(tz, signal),
		staleTime: 30_000,
		refetchInterval: 60_000,
	});

export const galleryCategoriesQuery = (uid: string) =>
	queryOptions({
		queryKey: inboxKeys.galleryCategories(uid),
		queryFn: ({ signal }) => getGallery(signal),
	});

export const galleryPhotosQuery = (uid: string, categoryId: string) =>
	infiniteQueryOptions({
		queryKey: inboxKeys.galleryPhotos(uid, categoryId),
		queryFn: ({ pageParam, signal }) =>
			listGalleryPhotos({ categoryId, cursor: pageParam, limit: 40 }, signal),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.nextCursor,
	});

/** Website visitors (docs/api/visitors-v1.md); the period switch keeps the old numbers shown. */
export const visitorsQuery = (uid: string, tz: string, days: VisitorPeriod) =>
	queryOptions({
		queryKey: inboxKeys.visitors(uid, tz, days),
		queryFn: ({ signal }) => getVisitorStats(tz, days, signal),
		staleTime: 30_000,
		placeholderData: keepPreviousData,
	});

/** Cashouts (docs/api/cashout-v1.md). No socket events, so the lists refetch every 15 s. */
export const cashoutsQuery = (uid: string, status: "pending" | "cleared") =>
	queryOptions({
		queryKey: inboxKeys.cashouts(uid, status),
		queryFn: ({ signal }) => listCashouts(status, signal),
		refetchInterval: 15_000,
		staleTime: 5_000,
	});

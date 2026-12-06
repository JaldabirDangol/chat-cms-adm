import { describe, expect, test } from "bun:test";
import type { Conversation, InboxView } from "@lqz/chat-core/api/schemas";
import { flattenPages, type InboxPages } from "@lqz/chat-core/chat/inbox";
import type { ThreadState } from "@lqz/chat-core/chat/messages";
import { QueryClient } from "@tanstack/react-query";
import {
	applyAgentPresence,
	applyConversation,
	applyCustomerPresence,
	applyMessage,
	deleteConversation,
	patchConversation,
	setOpenConversation,
	visibleInView,
} from "./inboxCache";
import { inboxKeys } from "./inboxQueries";

const ME = "agent-me";
const at = (h: number) => `2026-12-05T${String(h).padStart(2, "0")}:00:00.000Z`;

function conv(
	id: string,
	h: number,
	opts: Partial<Conversation> = {},
): Conversation {
	return {
		id,
		customer: {
			id: `u-${id}`,
			name: `Cust ${id}`,
			email: `${id}@x.co`,
			avatarUrl: null,
			nickname: null,
			scamAlert: false,
		},
		status: "open",
		assignedAgent: null,
		lastMessage: null,
		lastMessageAt: at(h),
		customerLastReadMessageId: null,
		agentLastReadMessageId: null,
		unreadCount: 0,
		closedAt: null,
		createdAt: at(0),
		...opts,
	};
}

function seed(qc: QueryClient, view: InboxView, list: Conversation[], q = "") {
	qc.setQueryData<InboxPages>(inboxKeys.list(ME, view, q), {
		pages: [{ conversations: list, nextCursor: null }],
		pageParams: [null],
	});
}
const ids = (qc: QueryClient, view: InboxView, q = "") =>
	flattenPages(qc.getQueryData<InboxPages>(inboxKeys.list(ME, view, q))).map(
		(c) => c.id,
	);

describe("applyConversation across cached views", () => {
	test("assignment moves between Unassigned and Mine, All re-sorts", () => {
		const qc = new QueryClient();
		const a = conv("a", 10);
		const b = conv("b", 9);
		seed(qc, "all", [a, b]);
		seed(qc, "unassigned", [a, b]);
		seed(qc, "mine", []);
		applyConversation(qc, ME, {
			...b,
			assignedAgent: { id: ME, name: "Me", avatarUrl: null },
			lastMessageAt: at(11),
		});
		expect(ids(qc, "all")).toEqual(["b", "a"]);
		expect(ids(qc, "unassigned")).toEqual(["a"]);
		expect(ids(qc, "mine")).toEqual(["b"]);
		expect(
			qc.getQueryData<Conversation>(inboxKeys.conversation(ME, "b"))
				?.assignedAgent?.id,
		).toBe(ME);
	});

	test("closed conversations stay listed; a new conversation appears where it belongs", () => {
		const qc = new QueryClient();
		seed(qc, "all", [conv("a", 10)]);
		applyConversation(
			qc,
			ME,
			conv("a", 10, { status: "closed", closedAt: at(12) }),
		);
		expect(ids(qc, "all")).toEqual(["a"]);
		applyConversation(qc, ME, conv("n", 13));
		expect(ids(qc, "all")).toEqual(["n", "a"]);
	});

	test("Unread: read conversations leave, except the open one", () => {
		const qc = new QueryClient();
		seed(qc, "unread", [
			conv("a", 10, { unreadCount: 1 }),
			conv("b", 9, { unreadCount: 2 }),
		]);
		setOpenConversation("a");
		applyConversation(qc, ME, conv("a", 10, { unreadCount: 0 }));
		applyConversation(qc, ME, conv("b", 9, { unreadCount: 0 }));
		expect(ids(qc, "unread")).toEqual(["a"]);
		// New unread conversation arrives; a read one that is not open never joins.
		applyConversation(qc, ME, conv("c", 11, { unreadCount: 1 }));
		applyConversation(qc, ME, conv("d", 12));
		expect(ids(qc, "unread")).toEqual(["c", "a"]);
		setOpenConversation(null);
		const a = conv("a", 10, { unreadCount: 0 });
		expect(visibleInView(a, "unread", null)).toBe(false);
		expect(visibleInView(a, "unread", "a")).toBe(true);
		expect(visibleInView(a, "all", null)).toBe(true);
	});

	test("search lists only take matches", () => {
		const qc = new QueryClient();
		seed(qc, "all", [], "zed");
		applyConversation(qc, ME, conv("a", 10));
		expect(ids(qc, "all", "zed")).toEqual([]);
		applyConversation(qc, ME, {
			...conv("z", 10),
			customer: {
				id: "u",
				name: "Zed",
				email: "z@x.co",
				avatarUrl: null,
				nickname: null,
				scamAlert: false,
			},
		});
		expect(ids(qc, "all", "zed")).toEqual(["z"]);
		// Nickname search, like the server.
		applyConversation(qc, ME, {
			...conv("n", 11),
			customer: {
				id: "n",
				name: "Ann",
				email: "a@x.co",
				avatarUrl: null,
				nickname: "Zed's friend",
				scamAlert: false,
			},
		});
		expect(ids(qc, "all", "zed")).toEqual(["n", "z"]);
	});
});

describe("applyMessage", () => {
	test("re-sorts, bumps unread once, merges into a cached thread", () => {
		const qc = new QueryClient();
		seed(qc, "all", [conv("a", 10), conv("b", 9)]);
		qc.setQueryData<ThreadState>(inboxKeys.thread(ME, "b"), {
			messages: [],
			hasMore: false,
		});
		const m = {
			id: "m1",
			conversationId: "b",
			clientId: null,
			sender: {
				id: "u-b",
				name: "Cust b",
				avatarUrl: null,
				role: "customer" as const,
			},
			body: "hi",
			attachments: [],
			createdAt: at(11),
		};
		expect(applyMessage(qc, ME, m).map((x) => x.id)).toEqual(["m1"]);
		expect(applyMessage(qc, ME, m)).toEqual([]); // duplicate event
		expect(ids(qc, "all")).toEqual(["b", "a"]);
		const list = flattenPages(
			qc.getQueryData<InboxPages>(inboxKeys.list(ME, "all", "")),
		);
		expect(list[0]?.unreadCount).toBe(1);
		expect(list[0]?.lastMessage?.body).toBe("hi");
		expect(
			qc.getQueryData<ThreadState>(inboxKeys.thread(ME, "b"))?.messages,
		).toHaveLength(1);
	});

	test("unknown conversation: no-op (conversation.updated will add it)", () => {
		const qc = new QueryClient();
		seed(qc, "all", []);
		applyMessage(qc, ME, {
			id: "m",
			conversationId: "zz",
			clientId: null,
			sender: { id: "u", name: "U", avatarUrl: null, role: "customer" },
			body: "x",
			attachments: [],
			createdAt: at(1),
		});
		expect(ids(qc, "all")).toEqual([]);
	});
});

test("patchConversation clears unread locally; agent presence", () => {
	const qc = new QueryClient();
	seed(qc, "all", [conv("a", 10, { unreadCount: 3 })]);
	patchConversation(qc, ME, "a", (c) => ({ ...c, unreadCount: 0 }));
	expect(
		flattenPages(qc.getQueryData<InboxPages>(inboxKeys.list(ME, "all", "")))[0]
			?.unreadCount,
	).toBe(0);
	qc.setQueryData(inboxKeys.agents(ME), [
		{ id: "x", name: "X", avatarUrl: null, email: "x@x", online: false },
	]);
	applyAgentPresence(qc, ME, "x", true);
	expect(
		qc.getQueryData<{ online: boolean }[]>(inboxKeys.agents(ME))?.[0]?.online,
	).toBe(true);
});

test("customer presence updates the loaded online list only", () => {
	const qc = new QueryClient();
	applyCustomerPresence(qc, ME, "c1", true);
	expect(qc.getQueryData(inboxKeys.onlineCustomers(ME))).toBeUndefined();
	qc.setQueryData<string[]>(inboxKeys.onlineCustomers(ME), ["c0"]);
	applyCustomerPresence(qc, ME, "c1", true);
	applyCustomerPresence(qc, ME, "c1", true);
	expect(qc.getQueryData(inboxKeys.onlineCustomers(ME))).toEqual(["c0", "c1"]);
	applyCustomerPresence(qc, ME, "c0", false);
	expect(qc.getQueryData(inboxKeys.onlineCustomers(ME))).toEqual(["c1"]);
});

describe("deleteConversation (customer deleted their account)", () => {
	test("removed from every cached view; detail and thread forgotten", () => {
		const qc = new QueryClient();
		const a = conv("a", 9);
		const b = conv("b", 8, { unreadCount: 1 });
		seed(qc, "all", [a, b]);
		seed(qc, "unread", [b]);
		qc.setQueryData(inboxKeys.conversation(ME, "b"), b);
		qc.setQueryData(inboxKeys.thread(ME, "b"), { messages: [] });
		deleteConversation(qc, ME, "b");
		expect(ids(qc, "all")).toEqual(["a"]);
		expect(ids(qc, "unread")).toEqual([]);
		expect(qc.getQueryData(inboxKeys.conversation(ME, "b"))).toBeUndefined();
		expect(qc.getQueryData(inboxKeys.thread(ME, "b"))).toBeUndefined();
	});
});

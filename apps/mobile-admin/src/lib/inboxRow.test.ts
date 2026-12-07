import { describe, expect, test } from "bun:test";
import { AGENT, conv, ME, msg } from "@lqz/chat-core/chat/fixtures";
import {
	countLabel,
	emptyText,
	markedRead,
	markReadTarget,
	rowView,
	swipeActions,
	swipeOutcome,
} from "./inboxRow";

const now = new Date("2026-12-06T12:00:00Z");
const me = { id: AGENT, name: "Sam Agent", avatarUrl: null };
const other = { id: "other", name: "Kim Lee", avatarUrl: null };
const fromCustomer = msg("m2", "2026-12-06T11:58:00Z", {
	from: ME,
	body: "hello\nthere",
});

describe("rowView", () => {
	test("nickname first, Google name under it; preview, time, unread, assignee", () => {
		const c = conv("c1", "2026-12-06T11:58:00Z", {
			lastMessage: fromCustomer,
			unreadCount: 2,
			customer: {
				...conv("c1", null).customer,
				nickname: "VIP Ann",
				scamAlert: true,
			},
			assignedAgent: other,
		});
		const r = rowView(c, AGENT, now, { online: true });
		expect(r.title).toBe("VIP Ann");
		expect(r.subtitle).toBe("Customer c1");
		expect(r.preview).toBe("hello there");
		expect(r.time).toBe("2m");
		expect(r.unread).toBe(2);
		expect(r.scam).toBe(true);
		expect(r.assignee).toBe("Kim");
		expect(r.label).toContain("flagged as scammer");
		expect(r.label).toContain("online");
		expect(r.label).toContain("2 unread messages");
		expect(r.label).toContain("assigned to Kim");
	});

	test("our own message gets 'You:'; mine shows 'You'; typing replaces the preview", () => {
		const c = conv("c1", "2026-12-06T11:00:00Z", {
			lastMessage: msg("m1", "2026-12-06T11:00:00Z", { body: "on it" }),
			assignedAgent: me,
		});
		const r = rowView(c, AGENT, now);
		expect(r.preview).toBe("You: on it");
		expect(r.assignee).toBe("You");
		expect(r.subtitle).toBeNull();
		expect(r.label).toContain("assigned to you");
		expect(rowView(c, AGENT, now, { typing: true }).preview).toBe("typing…");
	});

	test("unassigned and no preview", () => {
		const r = rowView(conv("c1", null), AGENT, now);
		expect(r.assignee).toBeNull();
		expect(r.preview).toBe("");
		expect(r.label).toContain("unassigned");
	});
});

describe("swipe actions", () => {
	test("assign to me only when it isn't mine already", () => {
		expect(swipeActions(conv("c", null), AGENT).assign).toBe(true);
		expect(
			swipeActions(conv("c", null, { assignedAgent: other }), AGENT).assign,
		).toBe(true);
		expect(
			swipeActions(conv("c", null, { assignedAgent: me }), AGENT).assign,
		).toBe(false);
	});

	test("mark read only with unread messages and a known newest message", () => {
		expect(swipeActions(conv("c", null), AGENT).markRead).toBe(false);
		expect(
			swipeActions(conv("c", null, { unreadCount: 1 }), AGENT).markRead,
		).toBe(false);
		const c = conv("c", "2026-12-06T11:58:00Z", {
			unreadCount: 1,
			lastMessage: fromCustomer,
		});
		expect(swipeActions(c, AGENT).markRead).toBe(true);
		expect(markReadTarget(c)).toBe("m2");
		expect(markedRead(c)).toEqual({
			...c,
			unreadCount: 0,
			agentLastReadMessageId: "m2",
		});
		const read = conv("c", null, { lastMessage: fromCustomer });
		expect(markReadTarget(read)).toBeNull();
		expect(markedRead(read)).toBe(read);
	});

	test("release past the threshold commits; before it, nothing", () => {
		const both = { assign: true, markRead: true };
		expect(swipeOutcome(80, 80, both)).toBe("assign");
		expect(swipeOutcome(79, 80, both)).toBeNull();
		expect(swipeOutcome(-80, 80, both)).toBe("markRead");
		expect(
			swipeOutcome(-120, 80, { assign: true, markRead: false }),
		).toBeNull();
		expect(swipeOutcome(120, 80, { assign: false, markRead: true })).toBeNull();
	});
});

test("view counts and empty texts", () => {
	const counts = { all: 120, unread: 0, unassigned: 3, mine: 1 };
	expect(countLabel(counts, "all")).toBe("99+");
	expect(countLabel(counts, "unread")).toBeNull();
	expect(countLabel(counts, "unassigned")).toBe("3");
	expect(countLabel(undefined, "mine")).toBeNull();
	expect(emptyText("unread", "")).toBe("No unread conversations.");
	expect(emptyText("all", "ann")).toContain("match");
});

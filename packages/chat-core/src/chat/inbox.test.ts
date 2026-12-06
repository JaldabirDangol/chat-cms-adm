import { describe, expect, test } from "bun:test";
import type { Conversation } from "../api/schemas";
import { AGENT, AGENT_2, conv, ME, msg } from "./fixtures";
import {
	appendPage,
	compareConversations,
	flattenPages,
	type InboxPages,
	lastUsedLabel,
	matchesQuery,
	matchesView,
	previewPrefix,
	relativeTime,
	removeConversation,
	upsertConversation,
	withMessage,
} from "./inbox";

const t = (h: number) => `2026-12-05T${String(h).padStart(2, "0")}:00:00Z`;
const ids = (d: InboxPages) => flattenPages(d).map((c) => c.id);
const pages = (
	...p: { list: Conversation[]; next: string | null }[]
): InboxPages => ({
	pages: p.map(({ list, next }) => ({
		conversations: list,
		nextCursor: next,
	})),
	pageParams: p.map((_, i) => (i === 0 ? null : `cur${i}`)),
});
const withMsg = (id: string, at: string, opts = {}) =>
	conv(id, at, { lastMessage: msg(`m-${id}`, at), ...opts });

describe("ordering and filters", () => {
	test("last message desc, nulls last, id desc on ties", () => {
		const list = [
			conv("a", null),
			conv("b", t(9)),
			conv("c", t(10)),
			conv("d", t(9)),
		].sort(compareConversations);
		expect(list.map((c) => c.id)).toEqual(["c", "d", "b", "a"]);
	});

	test("views mirror the server", () => {
		const open = withMsg("o", t(1));
		const mine = withMsg("m", t(1), {
			assignedAgent: { id: AGENT, name: "Sam", avatarUrl: null },
		});
		const theirs = withMsg("t", t(1), {
			assignedAgent: { id: AGENT_2, name: "Kim", avatarUrl: null },
		});
		const closed = withMsg("x", t(1), { status: "closed" as const });
		const unread = withMsg("u", t(1), { unreadCount: 2 });
		const empty = conv("e", null);
		const v = (c: Conversation) =>
			(["all", "unread", "unassigned", "mine"] as const).filter((view) =>
				matchesView(c, view, AGENT),
			);
		expect(v(open)).toEqual(["all", "unassigned"]);
		expect(v(mine)).toEqual(["all", "mine"]);
		expect(v(theirs)).toEqual(["all"]);
		// Closed conversations stay in the views (the inbox no longer closes them).
		expect(v(closed)).toEqual(["all", "unassigned"]);
		expect(v(unread)).toEqual(["all", "unread", "unassigned"]);
		expect(v(empty)).toEqual([]);
	});

	test("search matches name or email, case-insensitive", () => {
		const c = conv("z", t(1));
		expect(matchesQuery(c, "")).toBe(true);
		expect(matchesQuery(c, "  customer Z ")).toBe(true);
		expect(matchesQuery(c, "Z@EXAMPLE")).toBe(true);
		expect(matchesQuery(c, "nobody")).toBe(false);
	});
});

describe("upsertConversation (realtime re-sort)", () => {
	const a = conv("a", t(10));
	const b = conv("b", t(9));
	const c = conv("c", t(8));
	const d = conv("d", t(7));

	test("a new message moves a conversation to the top", () => {
		const data = pages({ list: [a, b, c], next: null });
		const next = upsertConversation(data, { ...c, lastMessageAt: t(11) }, true);
		expect(ids(next)).toEqual(["c", "a", "b"]);
	});

	test("new conversations appear in place", () => {
		const data = pages({ list: [a, c], next: null });
		expect(ids(upsertConversation(data, b, true))).toEqual(["a", "b", "c"]);
		expect(ids(upsertConversation(data, d, true))).toEqual(["a", "c", "d"]);
	});

	test("leaving the view removes it (e.g. assigned away, closed)", () => {
		const data = pages({ list: [a, b], next: null });
		expect(ids(upsertConversation(data, b, false))).toEqual(["a"]);
		// Not there and doesn't belong → same object.
		expect(upsertConversation(data, d, false)).toBe(data);
	});

	test("respects unloaded pages: an item sorting past the loaded end waits", () => {
		const data = pages({ list: [a, b], next: "cur1" });
		const next = upsertConversation(data, d, true);
		expect(ids(next)).toEqual(["a", "b"]);
		expect(next).toBe(data);
	});

	test("inserts into the right page and keeps cursors", () => {
		const data = pages(
			{ list: [a, c], next: "cur1" },
			{ list: [d], next: null },
		);
		const moved = upsertConversation(data, { ...d, lastMessageAt: t(9) }, true);
		expect(moved.pages.map((p) => p.conversations.map((x) => x.id))).toEqual([
			["a", "d", "c"],
			[],
		]);
		expect(moved.pages.map((p) => p.nextCursor)).toEqual(["cur1", null]);
	});

	test("updates in place when the position doesn't change", () => {
		const data = pages({ list: [a, b], next: null });
		const next = upsertConversation(data, { ...b, unreadCount: 3 }, true);
		expect(ids(next)).toEqual(["a", "b"]);
		expect(flattenPages(next)[1]?.unreadCount).toBe(3);
	});
});

describe("cursor pagination merge", () => {
	test("appending pages dedupes items that moved between fetches", () => {
		const a = conv("a", t(10));
		const b = conv("b", t(9));
		const c = conv("c", t(8));
		let data = appendPage(
			undefined,
			{ conversations: [a, b], nextCursor: "x" },
			null,
		);
		// "c" got a new message and moved into page 1 before page 2 arrived.
		data = upsertConversation(data, { ...c, lastMessageAt: t(11) }, true);
		data = appendPage(data, { conversations: [c], nextCursor: null }, "x");
		expect(ids(data)).toEqual(["c", "a", "b"]);
		expect(data.pageParams).toEqual([null, "x"]);
	});
});

describe("withMessage (live preview + unread)", () => {
	test("customer message bumps preview, time and unread", () => {
		const c = conv("a", t(9), { lastMessage: msg("m1", t(9), { from: ME }) });
		const m = { ...msg("m2", t(10), { from: ME }), conversationId: "a" };
		const next = withMessage(c, m);
		expect(next.lastMessage?.id).toBe("m2");
		expect(next.lastMessageAt).toBe(m.createdAt);
		expect(next.unreadCount).toBe(1);
		// Delivered again (or already applied by conversation.updated): no change.
		expect(withMessage(next, m)).toBe(next);
	});

	test("agent message updates preview without unread", () => {
		const c = conv("a", t(9));
		const m = { ...msg("m2", t(10), { from: AGENT }), conversationId: "a" };
		expect(withMessage(c, m).unreadCount).toBe(0);
	});

	test("other conversation's message is ignored", () => {
		const c = conv("a", t(9));
		expect(withMessage(c, msg("m", t(10)))).toBe(c);
	});
});

describe("list row helpers", () => {
	test("preview prefix", () => {
		expect(previewPrefix(msg("1", t(1), { from: ME }), AGENT)).toBe("");
		expect(previewPrefix(msg("1", t(1), { from: AGENT }), AGENT)).toBe("You: ");
		expect(previewPrefix(msg("1", t(1), { from: AGENT }), AGENT_2)).toBe(
			"Sam: ",
		);
	});

	test("relative time", () => {
		const now = new Date("2026-12-05T12:00:00Z");
		expect(relativeTime(null, now)).toBe("");
		expect(relativeTime("2026-12-05T11:59:30Z", now)).toBe("now");
		expect(relativeTime("2026-12-05T11:56:00Z", now)).toBe("4m");
		expect(relativeTime("2026-12-05T09:00:00Z", now)).toBe("3h");
		expect(relativeTime("2026-12-03T12:00:00Z", now)).toBe("2d");
		expect(relativeTime("2026-11-01T12:00:00Z", now)).toMatch(/Nov/);
	});
});

describe("removeConversation (account deleted)", () => {
	test("drops it from whichever page holds it", () => {
		const data = pages(
			{ list: [conv("a", t(9)), conv("b", t(8))], next: "x" },
			{ list: [conv("c", t(7))], next: null },
		);
		expect(ids(removeConversation(data, "c"))).toEqual(["a", "b"]);
		expect(ids(removeConversation(data, "a"))).toEqual(["b", "c"]);
	});
	test("unknown id returns the same object", () => {
		const data = pages({ list: [conv("a", t(9))], next: null });
		expect(removeConversation(data, "zz")).toBe(data);
	});
});

describe("lastUsedLabel (signed-in devices)", () => {
	const now = new Date("2026-12-05T12:00:00Z");
	test("recent, minutes, hours, days, then a date", () => {
		expect(lastUsedLabel("2026-12-05T11:59:40Z", now)).toBe("Used just now");
		expect(lastUsedLabel("2026-12-05T11:55:00Z", now)).toBe("Used 5m ago");
		expect(lastUsedLabel("2026-12-05T09:00:00Z", now)).toBe("Used 3h ago");
		expect(lastUsedLabel("2026-12-03T12:00:00Z", now)).toBe("Used 2d ago");
		expect(lastUsedLabel("2026-11-01T12:00:00Z", now)).toMatch(/^Used \S/);
		expect(lastUsedLabel("2026-11-01T12:00:00Z", now)).not.toMatch(/ago$/);
	});
});

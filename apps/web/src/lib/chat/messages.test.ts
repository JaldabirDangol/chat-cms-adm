import { describe, expect, test } from "bun:test";
import { msg } from "./fixtures";
import {
	applyMessages,
	applyOlderPage,
	catchUp,
	mergeMessages,
	newestId,
	oldestId,
	type ThreadState,
	unseen,
} from "./messages";

describe("mergeMessages", () => {
	test("dedupes by id and sorts by (createdAt, id)", () => {
		const a = msg("a", "2026-12-05T10:00:00Z");
		const b = msg("b", "2026-12-05T10:01:00Z");
		const c = msg("c", "2026-12-05T10:01:00Z");
		const merged = mergeMessages([b, a], [c, a, b]);
		expect(merged.map((m) => m.id)).toEqual(["a", "b", "c"]);
	});

	test("returns the same array when nothing changes", () => {
		const list = [msg("a", "2026-12-05T10:00:00Z")];
		expect(mergeMessages(list, [msg("a", "2026-12-05T10:00:00Z")])).toBe(list);
		expect(mergeMessages(list, [])).toBe(list);
	});

	test("an event delivered twice appears once", () => {
		const e = msg("x", "2026-12-05T10:00:00Z");
		let state: ThreadState = { messages: [], hasMore: false };
		state = applyMessages(state, [e]);
		state = applyMessages(state, [e]);
		expect(state.messages).toHaveLength(1);
	});
});

describe("pages and cursors", () => {
	test("older page prepends and updates hasMore", () => {
		const state = {
			messages: [msg("c", "2026-12-05T10:03:00Z")],
			hasMore: true,
		};
		const next = applyOlderPage(state, {
			messages: [
				msg("a", "2026-12-05T10:01:00Z"),
				msg("b", "2026-12-05T10:02:00Z"),
			],
			hasMore: false,
		});
		expect(next.messages.map((m) => m.id)).toEqual(["a", "b", "c"]);
		expect(next.hasMore).toBe(false);
		expect(oldestId(next)).toBe("a");
		expect(newestId(next)).toBe("c");
	});

	test("cursors on empty state", () => {
		expect(newestId(undefined)).toBe(null);
		expect(oldestId({ messages: [], hasMore: false })).toBe(null);
	});

	test("unseen returns only new ids", () => {
		const a = msg("a", "2026-12-05T10:00:00Z");
		const b = msg("b", "2026-12-05T10:01:00Z");
		expect(unseen([a], [a, b]).map((m) => m.id)).toEqual(["b"]);
	});
});

describe("catchUp", () => {
	test("pages with after= until hasMore is false", async () => {
		const pages: Record<string, { ids: string[]; hasMore: boolean }> = {
			m0: { ids: ["m1", "m2"], hasMore: true },
			m2: { ids: ["m3"], hasMore: false },
		};
		const cursors: string[] = [];
		const received: string[] = [];
		const all = await catchUp(
			"m0",
			async (after) => {
				cursors.push(after);
				const p = pages[after] ?? { ids: [], hasMore: false };
				return {
					messages: p.ids.map((id, i) => msg(id, `2026-12-05T10:0${i}:00Z`)),
					hasMore: p.hasMore,
				};
			},
			(ms) => received.push(...ms.map((m) => m.id)),
		);
		expect(cursors).toEqual(["m0", "m2"]);
		expect(received).toEqual(["m1", "m2", "m3"]);
		expect(all).toHaveLength(3);
	});

	test("stops on an empty page even if hasMore is true", async () => {
		let calls = 0;
		await catchUp(
			"m0",
			async () => {
				calls++;
				return { messages: [], hasMore: true };
			},
			() => {},
		);
		expect(calls).toBe(1);
	});
});

import { describe, expect, test } from "bun:test";
import {
	EMOJI_CATEGORIES,
	gridMove,
	insertAtCursor,
	MAX_RECENT_EMOJI,
	parseRecent,
	pushRecent,
} from "./emoji";

describe("insertAtCursor", () => {
	test("inserts at the caret", () => {
		expect(insertAtCursor("hello world", 5, 5, "🙂")).toEqual({
			value: "hello🙂 world",
			cursor: 5 + "🙂".length,
		});
	});

	test("replaces the selection", () => {
		expect(insertAtCursor("hello world", 6, 11, "🎮")).toEqual({
			value: "hello 🎮",
			cursor: 6 + "🎮".length,
		});
	});

	test("start, end, empty value", () => {
		expect(insertAtCursor("abc", 0, 0, "👍").value).toBe("👍abc");
		expect(insertAtCursor("", 0, 0, "👍")).toEqual({
			value: "👍",
			cursor: "👍".length,
		});
	});

	test("no or bad selection appends; reversed/out-of-range is normalised", () => {
		expect(insertAtCursor("abc", null, null, "!").value).toBe("abc!");
		expect(insertAtCursor("abc", 99, 120, "!").value).toBe("abc!");
		expect(insertAtCursor("abcd", 3, 1, "!")).toEqual({
			value: "a!d",
			cursor: 2,
		});
		expect(insertAtCursor("abc", -4, 1, "!").value).toBe("!bc");
	});
});

describe("recent emoji", () => {
	test("most recent first, unique, capped", () => {
		let r: string[] = [];
		r = pushRecent(r, "a");
		r = pushRecent(r, "b");
		r = pushRecent(r, "a");
		expect(r).toEqual(["a", "b"]);
		for (let i = 0; i < 40; i++) r = pushRecent(r, String(i));
		expect(r).toHaveLength(MAX_RECENT_EMOJI);
		expect(r[0]).toBe("39");
	});

	test("parse tolerates junk", () => {
		expect(parseRecent(null)).toEqual([]);
		expect(parseRecent("{")).toEqual([]);
		expect(parseRecent('{"a":1}')).toEqual([]);
		expect(parseRecent('["🙂", 3, "👍"]')).toEqual(["🙂", "👍"]);
	});
});

describe("grid keyboard navigation", () => {
	test("arrows, edges, home/end", () => {
		expect(gridMove("ArrowRight", 0, 10, 8)).toBe(1);
		expect(gridMove("ArrowRight", 9, 10, 8)).toBe(9);
		expect(gridMove("ArrowLeft", 0, 10, 8)).toBe(0);
		expect(gridMove("ArrowDown", 1, 10, 8)).toBe(9);
		expect(gridMove("ArrowDown", 3, 10, 8)).toBe(3);
		expect(gridMove("ArrowUp", 9, 10, 8)).toBe(1);
		expect(gridMove("Home", 5, 10, 8)).toBe(0);
		expect(gridMove("End", 0, 10, 8)).toBe(9);
		expect(gridMove("a", 0, 10, 8)).toBe(null);
		expect(gridMove("ArrowRight", 0, 0, 8)).toBe(null);
	});
});

test("curated set: no duplicates, every category non-empty", () => {
	const all = EMOJI_CATEGORIES.flatMap((c) => c.emoji);
	expect(new Set(all).size).toBe(all.length);
	for (const c of EMOJI_CATEGORIES) expect(c.emoji.length).toBeGreaterThan(0);
});

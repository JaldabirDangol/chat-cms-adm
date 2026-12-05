import { describe, expect, test } from "bun:test";
import {
	dayDate,
	delta,
	formatDuration,
	hourLabel,
	niceTicks,
	peakIndex,
} from "./stats";

describe("formatDuration", () => {
	test("rounds to the most useful unit", () => {
		expect(formatDuration(0)).toBe("<1 min");
		expect(formatDuration(59)).toBe("<1 min");
		expect(formatDuration(600)).toBe("10 min");
		expect(formatDuration(3600)).toBe("1 h");
		expect(formatDuration(3900)).toBe("1 h 5 min");
		expect(formatDuration(86400 * 2 + 3 * 3600 + 120)).toBe("2 d 3 h");
		expect(formatDuration(86400)).toBe("1 d");
		expect(formatDuration(-5)).toBe("<1 min");
	});
});

describe("delta", () => {
	test("direction follows the sign", () => {
		expect(delta(5, 2)).toEqual({ diff: 3, direction: "up" });
		expect(delta(1, 4)).toEqual({ diff: -3, direction: "down" });
		expect(delta(0, 0)).toEqual({ diff: 0, direction: "same" });
	});
});

describe("niceTicks", () => {
	test("integer steps of 1, 2 or 5 that cover the max", () => {
		expect(niceTicks(0)).toEqual([0, 1]);
		expect(niceTicks(1)).toEqual([0, 1]);
		expect(niceTicks(3)).toEqual([0, 1, 2, 3]);
		expect(niceTicks(7)).toEqual([0, 2, 4, 6, 8]);
		expect(niceTicks(10)).toEqual([0, 5, 10]);
		expect(niceTicks(37)).toEqual([0, 10, 20, 30, 40]);
		expect(niceTicks(1234)).toEqual([0, 500, 1000, 1500]);
	});
	test("never more than five ticks", () => {
		for (let m = 1; m < 5000; m += 37) {
			const t = niceTicks(m);
			expect(t.length).toBeLessThanOrEqual(5);
			expect(t.at(-1)).toBeGreaterThanOrEqual(m);
		}
	});
});

describe("peakIndex", () => {
	test("earliest maximum, null when empty", () => {
		expect(peakIndex([0, 0, 0])).toBeNull();
		expect(peakIndex([1, 3, 3, 2])).toBe(1);
		expect(peakIndex([])).toBeNull();
	});
});

test("hourLabel and dayDate", () => {
	expect(hourLabel(7)).toBe("07:00");
	expect(hourLabel(18)).toBe("18:00");
	const d = dayDate("2026-03-18");
	expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 2, 18]);
});

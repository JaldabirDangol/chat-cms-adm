import { describe, expect, test } from "bun:test";
import { countUpValue, easeOutExpo } from "./CountUp";

describe("count-up", () => {
	test("easing is clamped to 0…1 and ends exactly", () => {
		expect(easeOutExpo(-1)).toBe(0);
		expect(easeOutExpo(0)).toBe(0);
		expect(easeOutExpo(1)).toBe(1);
		expect(easeOutExpo(2)).toBe(1);
	});

	test("fast start, soft settle", () => {
		expect(easeOutExpo(0.25)).toBeGreaterThan(0.8);
	});

	test("values are whole numbers that land on the target", () => {
		expect(countUpValue(0, 37, 0)).toBe(0);
		expect(countUpValue(0, 37, 1)).toBe(37);
		expect(Number.isInteger(countUpValue(0, 37, 0.33))).toBe(true);
	});

	test("counts down as well as up", () => {
		expect(countUpValue(10, 4, 1)).toBe(4);
		expect(countUpValue(10, 4, 0.5)).toBeLessThan(10);
	});
});

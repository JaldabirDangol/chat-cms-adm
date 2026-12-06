import { describe, expect, test } from "bun:test";
import { clampOffset, normalisedPointer, revealDistance } from "./motion";

describe("motion helpers", () => {
	test("reveal distance is shorter on phones", () => {
		expect(revealDistance(true)).toBe(24);
		expect(revealDistance(false)).toBe(40);
	});

	test("offsets are clamped both ways", () => {
		expect(clampOffset(20, 8)).toBe(8);
		expect(clampOffset(-20, 8)).toBe(-8);
		expect(clampOffset(3, 8)).toBe(3);
	});

	test("pointer is normalised to -1…1 around the box centre", () => {
		const box = { left: 100, top: 50, width: 200, height: 100 };
		expect(normalisedPointer(200, 100, box)).toEqual({ x: 0, y: 0 });
		expect(normalisedPointer(100, 50, box)).toEqual({ x: -1, y: -1 });
		expect(normalisedPointer(300, 150, box)).toEqual({ x: 1, y: 1 });
	});

	test("an empty box never divides by zero", () => {
		const box = { left: 0, top: 0, width: 0, height: 0 };
		expect(normalisedPointer(10, 10, box)).toEqual({ x: 0, y: 0 });
	});
});

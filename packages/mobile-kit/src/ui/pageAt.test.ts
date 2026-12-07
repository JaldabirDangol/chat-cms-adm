import { expect, test } from "bun:test";
import { pageAt } from "./pageAt";

test("the page that is mostly in view", () => {
	expect(pageAt(0, 360, 3)).toBe(0);
	expect(pageAt(170, 360, 3)).toBe(0);
	expect(pageAt(190, 360, 3)).toBe(1);
	expect(pageAt(720, 360, 3)).toBe(2);
});

test("stays inside the list (overscroll, nothing measured yet)", () => {
	expect(pageAt(-50, 360, 3)).toBe(0);
	expect(pageAt(2000, 360, 3)).toBe(2);
	expect(pageAt(100, 0, 3)).toBe(0);
	expect(pageAt(100, 360, 0)).toBe(0);
});

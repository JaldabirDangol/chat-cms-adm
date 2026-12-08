import { describe, expect, test } from "bun:test";
import { navItems, pad } from "./nav";

describe("nav", () => {
	test("pads indexes to two digits", () => {
		expect(pad(1)).toBe("01");
		expect(pad(12)).toBe("12");
	});

	test("routes are unique", () => {
		expect(new Set(navItems.map((n) => n.to)).size).toBe(navItems.length);
	});

	test("Download is in the menu, before Chat", () => {
		expect(navItems.map((n) => n.to)).toEqual([
			"/",
			"/about",
			"/rules",
			"/download",
			"/chat",
		]);
	});
});

import { describe, expect, test } from "bun:test";
import { parseLinkDraft, sameLink } from "./galleryLink";

describe("parseLinkDraft", () => {
	test("blank removes the link", () => {
		expect(parseLinkDraft("  ", " ")).toEqual({ link: null });
	});
	test("trims and keeps a full address", () => {
		expect(
			parseLinkDraft(" Order now ", " https://example.com/a?b=1 "),
		).toEqual({
			link: { text: "Order now", url: "https://example.com/a?b=1" },
		});
	});
	test("adds https:// to a bare address", () => {
		expect(parseLinkDraft("Shop", "example.com/shop")).toEqual({
			link: { text: "Shop", url: "https://example.com/shop" },
		});
	});
	test("needs both halves", () => {
		expect("error" in parseLinkDraft("Shop", "")).toBe(true);
		expect("error" in parseLinkDraft("", "https://example.com")).toBe(true);
	});
	test("rejects what the API rejects", () => {
		for (const url of [
			"javascript:alert(1)",
			"mailto:a@example.com",
			"https://u:p@example.com",
			"https://exa mple.com",
		]) {
			expect("error" in parseLinkDraft("x", url)).toBe(true);
		}
		expect("error" in parseLinkDraft("x".repeat(61), "example.com")).toBe(true);
	});
});

test("sameLink", () => {
	expect(sameLink(null, null)).toBe(true);
	expect(sameLink({ text: "a", url: "https://x.io" }, null)).toBe(false);
	expect(
		sameLink(
			{ text: "a", url: "https://x.io" },
			{ text: "a", url: "https://x.io" },
		),
	).toBe(true);
});

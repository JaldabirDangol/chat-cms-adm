import { describe, expect, test } from "bun:test";
import { navItems, pad } from "../components/nav";
import { site } from "./site";

describe("site content", () => {
	test("required text fields are filled", () => {
		for (const value of [
			site.name,
			site.tagline,
			site.description,
			site.hero.text,
			site.about.lead,
		]) {
			expect(value.trim().length).toBeGreaterThan(0);
		}
		expect(site.hero.heading.length).toBeGreaterThan(0);
	});

	test("list items have unique titles (used as React keys)", () => {
		for (const list of [site.offerings, site.about.values, site.updates]) {
			const titles = list.map((i) => i.title);
			expect(new Set(titles).size).toBe(titles.length);
		}
	});

	test("chat copy is filled", () => {
		for (const value of [
			site.chat.heading,
			site.chat.text,
			site.chat.signIn.heading,
			site.chat.emptyThread,
			site.chat.offline.heading,
		]) {
			expect(value.trim().length).toBeGreaterThan(0);
		}
	});

	test("chat notes have unique titles", () => {
		const titles = site.chat.notes.map((n) => n.title);
		expect(new Set(titles).size).toBe(titles.length);
	});

	test("support channels use safe link schemes", () => {
		for (const c of site.chat.channels) {
			expect(c.href).toMatch(/^(mailto:|tel:|https:\/\/)/);
		}
	});

	test("update dates are valid ISO dates", () => {
		for (const u of site.updates) {
			expect(Number.isNaN(Date.parse(u.publishedAt))).toBe(false);
		}
	});
});

describe("nav", () => {
	test("pads indexes to two digits", () => {
		expect(pad(1)).toBe("01");
		expect(pad(12)).toBe("12");
	});

	test("routes are unique", () => {
		expect(new Set(navItems.map((n) => n.to)).size).toBe(navItems.length);
	});
});

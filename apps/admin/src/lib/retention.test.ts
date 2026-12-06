import { describe, expect, test } from "bun:test";
import { retentionLabel, shortensRetention } from "./retention";

describe("retentionLabel", () => {
	test("months and years", () => {
		expect(retentionLabel(3)).toBe("3 months");
		expect(retentionLabel(6)).toBe("6 months");
		expect(retentionLabel(12)).toBe("1 year");
		expect(retentionLabel(24)).toBe("2 years");
	});
});

describe("shortensRetention", () => {
	test("turning deletion on needs confirmation", () => {
		expect(shortensRetention(null, 12)).toBe(true);
	});
	test("a shorter limit needs confirmation", () => {
		expect(shortensRetention(24, 6)).toBe(true);
	});
	test("a longer limit or turning it off does not", () => {
		expect(shortensRetention(6, 24)).toBe(false);
		expect(shortensRetention(12, null)).toBe(false);
		expect(shortensRetention(null, null)).toBe(false);
		expect(shortensRetention(12, 12)).toBe(false);
	});
});

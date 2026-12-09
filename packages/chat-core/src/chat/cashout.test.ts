import { describe, expect, test } from "bun:test";
import { formatAmount, parseAmountCents } from "./cashout";

describe("parseAmountCents", () => {
	test("accepts whole and decimal amounts", () => {
		expect(parseAmountCents("25")).toBe(2500);
		expect(parseAmountCents(" 25.5 ")).toBe(2550);
		expect(parseAmountCents("1,250.07")).toBe(125007);
		expect(parseAmountCents("0.01")).toBe(1);
	});
	test("rejects zero, negatives, junk, 3 decimals and too large", () => {
		for (const bad of ["", "0", "0.00", "-5", "abc", "1.234", "1e3", "1,000,000.01", "$5"])
			expect(parseAmountCents(bad)).toBeNull();
	});
});

test("formatAmount", () => {
	expect(formatAmount(255000)).toBe("2,550.00");
	expect(formatAmount(5)).toBe("0.05");
});

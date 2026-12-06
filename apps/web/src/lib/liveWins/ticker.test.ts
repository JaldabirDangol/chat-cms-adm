import { describe, expect, test } from "bun:test";
import { tickerSeconds } from "./ticker";

describe("tickerSeconds", () => {
	test("never faster than 20s a loop", () => {
		expect(tickerSeconds(0)).toBe(20);
		expect(tickerSeconds(1)).toBe(20);
	});
	test("grows with the number of wins", () => {
		expect(tickerSeconds(10)).toBe(70);
		expect(tickerSeconds(20)).toBe(140);
	});
});

import { describe, expect, test } from "bun:test";
import { mergeSuggestions } from "./liveWins";

describe("mergeSuggestions", () => {
	test("keeps order, first list first", () => {
		expect(mergeSuggestions(["Royal Ace", "Neon Reef"], ["Lucky 7"])).toEqual([
			"Royal Ace",
			"Neon Reef",
			"Lucky 7",
		]);
	});
	test("drops blanks and case-insensitive duplicates", () => {
		expect(
			mergeSuggestions(
				["Royal Ace", " "],
				["royal ace ", "Neon Reef", "Neon Reef"],
			),
		).toEqual(["Royal Ace", "Neon Reef"]);
	});
	test("empty", () => {
		expect(mergeSuggestions([], [])).toEqual([]);
	});
});

import { expect, test } from "bun:test";
import { matchSuggestions, parseGameNames } from "./games";

test("names from the website's games JSON; anything else is no suggestions", () => {
	expect(
		parseGameNames({
			status: "ok",
			games: [
				{ id: 1, name: " Alpha " },
				{ id: 2, name: " " },
			],
		}),
	).toEqual(["Alpha"]);
	expect(parseGameNames({ status: "unavailable" })).toEqual([]);
	expect(parseGameNames(null)).toEqual([]);
});

test("suggestions contain what is typed, skip an exact match, and are limited", () => {
	const names = ["Alpha", "Alphabet", "Beta", "Gamma"];
	expect(matchSuggestions(names, "alpha")).toEqual(["Alphabet"]);
	expect(matchSuggestions(names, "ET")).toEqual(["Alphabet", "Beta"]);
	expect(matchSuggestions(names, "", 2)).toEqual(["Alpha", "Alphabet"]);
	expect(matchSuggestions(names, "x")).toEqual([]);
});

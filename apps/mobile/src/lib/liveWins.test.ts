import { describe, expect, test } from "bun:test";
import type { Game } from "./cms";
import { gameOfWin, wonLabel } from "./liveWins";

const game = (id: number, name: string): Game => ({
	id,
	name,
	summary: null,
	image: {
		url: `https://x.test/${id}.png`,
		width: null,
		height: null,
		alt: "",
	},
});

describe("live wins", () => {
	test("finds the game whatever the case and spacing", () => {
		const games = [game(1, "Golden Koi"), game(2, "Ruby Rush")];
		expect(gameOfWin(" golden  koi ", games)?.id).toBe(1);
		expect(gameOfWin("Golden", games)).toBeUndefined();
		expect(gameOfWin("Ruby Rush", [])).toBeUndefined();
	});

	test("says when it was won", () => {
		const now = new Date("2026-12-07T12:00:00Z");
		expect(wonLabel("2026-12-07T11:59:40Z", now)).toBe("Just now");
		expect(wonLabel("2026-12-07T11:56:00Z", now)).toBe("4m ago");
		expect(wonLabel("2026-12-05T12:00:00Z", now)).toBe("2d ago");
		expect(wonLabel("2026-11-20T12:00:00Z", now)).not.toContain("ago");
	});
});

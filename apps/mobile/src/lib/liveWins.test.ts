import { describe, expect, test } from "bun:test";
import { wonLabel } from "./liveWins";

describe("live wins", () => {
	test("says when it was won", () => {
		const now = new Date("2026-12-07T12:00:00Z");
		expect(wonLabel("2026-12-07T11:59:40Z", now)).toBe("Just now");
		expect(wonLabel("2026-12-07T11:56:00Z", now)).toBe("4m ago");
		expect(wonLabel("2026-12-05T12:00:00Z", now)).toBe("2d ago");
		expect(wonLabel("2026-11-20T12:00:00Z", now)).not.toContain("ago");
	});
});

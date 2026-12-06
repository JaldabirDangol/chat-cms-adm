import { describe, expect, test } from "bun:test";
import {
	DEFAULT_QUIET_DAYS,
	daysSince,
	lastMessageLabel,
	parseQuietDays,
	quietSummary,
} from "./quiet";

describe("quiet players", () => {
	const now = new Date("2026-12-06T12:00:00Z");

	test("parseQuietDays accepts only the choices", () => {
		expect(parseQuietDays(30)).toBe(30);
		expect(parseQuietDays("90")).toBe(90);
		expect(parseQuietDays(5)).toBe(DEFAULT_QUIET_DAYS);
		expect(parseQuietDays("abc")).toBe(DEFAULT_QUIET_DAYS);
		expect(parseQuietDays(undefined)).toBe(DEFAULT_QUIET_DAYS);
	});

	test("daysSince counts whole days, never negative", () => {
		expect(daysSince("2026-11-24T12:00:00Z", now)).toBe(12);
		expect(daysSince("2026-11-24T13:00:00Z", now)).toBe(11);
		expect(daysSince("2026-12-07T00:00:00Z", now)).toBe(0);
	});

	test("labels", () => {
		expect(lastMessageLabel("2026-12-05T11:00:00Z", now)).toBe(
			"Last message 1 day ago",
		);
		expect(lastMessageLabel("2026-11-06T12:00:00Z", now)).toBe(
			"Last message 30 days ago",
		);
		expect(quietSummary(1, 7)).toBe("1 player hasn’t written in 7 days");
		expect(quietSummary(0, 30)).toBe("0 players haven’t written in 30 days");
	});
});

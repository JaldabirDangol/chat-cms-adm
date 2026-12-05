import { describe, expect, test } from "bun:test";
import { AGENT, AGENT_2, ME, msg } from "./fixtures";
import { buildTimeline, dayKey, dayLabel } from "./timeline";

// Local-time dates so day boundaries hold in any test timezone.
const at = (d: number, h: number, m = 0) =>
	new Date(2026, 11, d, h, m).toISOString();

describe("buildTimeline", () => {
	test("groups consecutive messages by sender", () => {
		const items = buildTimeline(
			[
				msg("1", at(5, 10, 0), { from: AGENT }),
				msg("2", at(5, 10, 1), { from: AGENT }),
				msg("3", at(5, 10, 2), { from: ME }),
				msg("4", at(5, 10, 3), { from: AGENT }),
			],
			ME,
		);
		expect(items.map((i) => i.type)).toEqual([
			"day",
			"group",
			"group",
			"group",
		]);
		const groups = items.filter((i) => i.type === "group");
		expect(groups.map((g) => g.messages.length)).toEqual([2, 1, 1]);
		expect(groups.map((g) => g.mine)).toEqual([false, true, false]);
	});

	test("agent view: every agent is on our side, grouped per sender", () => {
		const items = buildTimeline(
			[
				msg("1", at(5, 10, 0), { from: ME }),
				msg("2", at(5, 10, 1), { from: AGENT }),
				msg("3", at(5, 10, 2), { from: AGENT_2 }),
			],
			(m) => m.sender.role === "agent",
		);
		const groups = items.filter((i) => i.type === "group");
		expect(groups.map((g) => g.mine)).toEqual([false, true, true]);
		expect(groups.map((g) => g.senderId)).toEqual([ME, AGENT, AGENT_2]);
	});

	test("starts a new group after a 5 minute gap", () => {
		const items = buildTimeline(
			[msg("1", at(5, 10, 0)), msg("2", at(5, 10, 6))],
			ME,
		);
		expect(items.filter((i) => i.type === "group")).toHaveLength(2);
	});

	test("inserts a separator per day", () => {
		const items = buildTimeline(
			[msg("1", at(4, 23, 58)), msg("2", at(5, 0, 1))],
			ME,
		);
		expect(items.map((i) => i.type)).toEqual(["day", "group", "day", "group"]);
	});

	test("unsent messages start their own group", () => {
		const confirmed = msg("1", at(5, 10, 0), { from: ME });
		const pending = {
			...msg("local:c1", at(5, 10, 1), { from: ME, clientId: "c1" }),
			local: { status: "pending" as const, error: null, attempts: 0 },
		};
		const groups = buildTimeline([confirmed, pending], ME).filter(
			(i) => i.type === "group",
		);
		expect(groups).toHaveLength(2);
	});

	test("empty list", () => {
		expect(buildTimeline([], ME)).toEqual([]);
	});
});

describe("labels", () => {
	const now = new Date(2026, 11, 5, 12);
	test("today / yesterday / date", () => {
		expect(dayLabel(new Date(2026, 11, 5, 1), now)).toBe("Today");
		expect(dayLabel(new Date(2026, 11, 4, 23), now)).toBe("Yesterday");
		expect(dayLabel(new Date(2026, 10, 20), now, "en-US")).toBe("Nov 20, 2026");
	});
	test("dayKey is local calendar date", () => {
		expect(dayKey(new Date(2026, 0, 3, 23, 59))).toBe("2026-01-03");
	});
});

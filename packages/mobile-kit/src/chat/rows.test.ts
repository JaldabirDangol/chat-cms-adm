import { describe, expect, test } from "bun:test";
import { AGENT, ME, msg } from "@lqz/chat-core/chat/fixtures";
import type { ThreadMessage } from "@lqz/chat-core/chat/outbox";
import { localStatusText, messageKey, threadRows, typingLabel } from "./rows";

const NOW = new Date("2026-12-06T12:00:00");
const OPENED = NOW.getTime();
const isOurs = (m: { sender: { id: string } }) => m.sender.id === ME;

function local(
	clientId: string,
	at: string,
	status: "pending" | "failed",
	attempts = 0,
	error: string | null = null,
): ThreadMessage {
	return {
		...msg(`local:${clientId}`, at, { from: ME, clientId }),
		local: { status, attempts, error },
	};
}

describe("threadRows", () => {
	test("day separator, groups, positions, footers", () => {
		const rows = threadRows(
			[
				msg("a1", "2026-12-06T09:00:00", { from: AGENT }),
				msg("a2", "2026-12-06T09:01:00", { from: AGENT }),
				msg("m1", "2026-12-06T09:02:00", { from: ME }),
			],
			{ isOurs, openedAt: OPENED, now: NOW },
		);
		expect(rows.map((r) => r.type)).toEqual([
			"day",
			"message",
			"message",
			"footer",
			"message",
			"footer",
		]);
		const [day, a1, a2, , m1] = rows;
		expect(day?.type === "day" && day.label).toBe("Today");
		expect(a1?.type === "message" && [a1.position, a1.avatar, a1.mine]).toEqual(
			["first", false, false],
		);
		expect(a2?.type === "message" && [a2.position, a2.avatar]).toEqual([
			"last",
			true,
		]);
		expect(m1?.type === "message" && [m1.position, m1.mine, m1.avatar]).toEqual(
			["single", true, false],
		);
	});

	test("group label row when provided", () => {
		const rows = threadRows(
			[msg("a1", "2026-12-06T09:00:00", { from: AGENT })],
			{
				isOurs,
				openedAt: OPENED,
				now: NOW,
				groupLabel: (m, mine) => (mine ? null : m.sender.name),
			},
		);
		expect(rows[1]).toEqual({
			type: "label",
			key: expect.any(String),
			text: "Sam",
			mine: false,
		});
	});

	test("Seen: in the footer for a group's last message, under the bubble otherwise", () => {
		const messages = [
			msg("m1", "2026-12-06T09:00:00", { from: ME }),
			msg("m2", "2026-12-06T09:01:00", { from: ME }),
		];
		const last = threadRows(messages, {
			isOurs,
			seenId: "m2",
			openedAt: OPENED,
			now: NOW,
		});
		expect(last.find((r) => r.type === "footer")).toMatchObject({ seen: true });
		expect(last.some((r) => r.type === "message" && r.seen)).toBe(false);

		const middle = threadRows(messages, {
			isOurs,
			seenId: "m1",
			openedAt: OPENED,
			now: NOW,
		});
		expect(middle.find((r) => r.type === "footer")).toMatchObject({
			seen: false,
		});
		expect(
			middle.find((r) => r.type === "message" && r.message.id === "m1"),
		).toMatchObject({ seen: true });
	});

	test("unsent messages: own group, no footer, animate, key survives confirmation", () => {
		const pending = local("c1", "2026-12-06T09:05:00", "pending");
		const rows = threadRows(
			[msg("m1", "2026-12-06T09:04:00", { from: ME }), pending],
			{ isOurs, openedAt: OPENED, now: NOW },
		);
		expect(rows.map((r) => r.type)).toEqual([
			"day",
			"message",
			"footer",
			"message",
		]);
		const row = rows[3];
		expect(row?.type === "message" && row.animate).toBe(true);
		const confirmed = msg("srv-1", "2026-12-06T09:05:00", {
			from: ME,
			clientId: "c1",
		});
		expect(messageKey(confirmed)).toBe(messageKey(pending));
	});

	test("history doesn't animate; messages after opening do", () => {
		const rows = threadRows(
			[msg("old", "2026-12-06T09:00:00"), msg("new", "2026-12-06T12:00:05")],
			{ isOurs, openedAt: OPENED, now: NOW },
		);
		const animate = rows.flatMap((r) =>
			r.type === "message" ? [[r.message.id, r.animate]] : [],
		);
		expect(animate).toEqual([
			["old", false],
			["new", true],
		]);
	});
});

describe("labels", () => {
	test("typingLabel", () => {
		expect(typingLabel([])).toBe("");
		expect(typingLabel(["Ann"])).toBe("Ann is typing");
		expect(typingLabel(["Ann", "Sam"])).toBe("Ann and Sam are typing");
		expect(typingLabel(["A", "B", "C"])).toBe("3 people are typing");
	});

	test("localStatusText", () => {
		expect(localStatusText(msg("x", "2026-12-06T09:00:00"))).toBeNull();
		expect(localStatusText(local("a", "2026-12-06T09:00:00", "pending"))).toBe(
			"Sending…",
		);
		expect(
			localStatusText(local("a", "2026-12-06T09:00:00", "pending", 2)),
		).toBe("Not delivered yet — retrying…");
		expect(
			localStatusText(
				local("a", "2026-12-06T09:00:00", "failed", 0, "Offline"),
			),
		).toBe("Not sent — Offline");
		expect(localStatusText(local("a", "2026-12-06T09:00:00", "failed"))).toBe(
			"Not sent",
		);
	});
});

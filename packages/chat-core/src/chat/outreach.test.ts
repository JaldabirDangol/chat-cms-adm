import { describe, expect, test } from "bun:test";
import type { QuietCustomer } from "../api/schemas";
import {
	eligibility,
	fillName,
	ineligibleLabel,
	resultSummary,
} from "./outreach";

const now = new Date("2026-12-07T12:00:00Z");
const daysAgo = (d: number) =>
	new Date(now.getTime() - d * 86_400_000).toISOString();
const cfg = { minQuietDays: 15, cooldownDays: 15 };

function customer(over: Partial<QuietCustomer> = {}): QuietCustomer {
	return {
		id: "c1",
		name: "Ana",
		email: "ana@example.com",
		avatarUrl: null,
		conversationId: "v1",
		lastMessageAt: daysAgo(20),
		lastReached: { chat: null, email: null },
		emailUnsubscribed: false,
		...over,
	};
}

describe("eligibility", () => {
	test("quiet for at least 15 days and never reached", () => {
		expect(eligibility(customer(), "chat", cfg, now)).toEqual({ ok: true });
		expect(
			eligibility(customer({ lastMessageAt: daysAgo(15) }), "email", cfg, now),
		).toEqual({ ok: true });
	});

	test("quiet for less than 15 days", () => {
		const e = eligibility(
			customer({ lastMessageAt: daysAgo(10) }),
			"chat",
			cfg,
			now,
		);
		expect(e.ok).toBe(false);
		if (!e.ok) {
			expect(e.reason).toBe("not_quiet");
			expect(e.until?.toISOString()).toBe(
				new Date(now.getTime() + 5 * 86_400_000).toISOString(),
			);
		}
	});

	test("cooldown is per channel", () => {
		const c = customer({ lastReached: { chat: daysAgo(3), email: null } });
		expect(eligibility(c, "chat", cfg, now)).toMatchObject({
			ok: false,
			reason: "reached_recently",
		});
		expect(eligibility(c, "email", cfg, now)).toEqual({ ok: true });
		const later = customer({ lastReached: { chat: daysAgo(16), email: null } });
		expect(eligibility(later, "chat", cfg, now)).toEqual({ ok: true });
	});

	test("unsubscribed only blocks email", () => {
		const c = customer({ emailUnsubscribed: true });
		expect(eligibility(c, "email", cfg, now)).toMatchObject({
			ok: false,
			reason: "unsubscribed",
		});
		expect(eligibility(c, "chat", cfg, now)).toEqual({ ok: true });
	});
});

describe("ineligibleLabel", () => {
	test("words", () => {
		const recent = customer({ lastMessageAt: daysAgo(9) });
		const e1 = eligibility(recent, "chat", cfg, now);
		if (e1.ok) throw new Error("expected not ok");
		expect(ineligibleLabel(e1, recent, "chat", now)).toBe(
			"Quiet 9 days, too recent — from Dec 13",
		);
		const reached = customer({
			lastReached: { chat: null, email: daysAgo(1) },
		});
		const e2 = eligibility(reached, "email", cfg, now);
		if (e2.ok) throw new Error("expected not ok");
		expect(ineligibleLabel(e2, reached, "email", now)).toBe(
			"Emailed 1 day ago — from Dec 21",
		);
	});
});

test("fillName", () => {
	expect(fillName("Hi {name}, bye {name}", " Ana ")).toBe("Hi Ana, bye Ana");
});

describe("resultSummary", () => {
	test("all sent", () => {
		expect(
			resultSummary(
				[
					{ customerId: "a", status: "sent", reason: null },
					{ customerId: "b", status: "sent", reason: null },
				],
				"chat",
			),
		).toBe("Sent to 2 players.");
	});
	test("email with skips", () => {
		expect(
			resultSummary(
				[
					{ customerId: "a", status: "queued", reason: null },
					{ customerId: "b", status: "skipped", reason: "unsubscribed" },
					{ customerId: "c", status: "skipped", reason: "reached_recently" },
				],
				"email",
			),
		).toBe(
			"Email on its way to 1 player. 2 skipped (1 unsubscribed, 1 reached recently).",
		);
	});
	test("nobody reached", () => {
		expect(
			resultSummary(
				[{ customerId: "a", status: "skipped", reason: "not_quiet" }],
				"chat",
			),
		).toBe("Nobody was reached: 1 skipped (wrote to us recently).");
	});
});

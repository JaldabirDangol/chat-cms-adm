import { describe, expect, test } from "bun:test";
import { messageSchema } from "@lqz/chat-core/api/schemas";
import { threadRows } from "../chat/rows";
import { SAMPLE_AGENT, SAMPLE_CUSTOMER, sampleThread } from "./sampleThread";

const NOW = new Date("2026-12-06T12:00:00Z");

describe("sample thread (dev preview data)", () => {
	test("is clearly sample data", () => {
		expect(SAMPLE_CUSTOMER.name).toMatch(/^Sample /);
		expect(SAMPLE_AGENT.name).toMatch(/^Sample /);
	});

	test("confirmed messages match the API schema", () => {
		for (const m of sampleThread(NOW).messages.filter((x) => !x.local)) {
			const { local: _, ...wire } = m;
			expect(messageSchema.safeParse(wire).success).toBe(true);
		}
	});

	test("customer view: our messages on the right, Seen on our last read one", () => {
		const t = sampleThread(NOW, "customer");
		expect(t.myId).toBe(SAMPLE_CUSTOMER.id);
		expect(t.seenId).toBe("s6");
		const rows = threadRows(t.messages, {
			isOurs: t.isOurs,
			seenId: t.seenId,
			openedAt: NOW.getTime(),
			now: NOW,
		});
		const days = rows.filter((r) => r.type === "day").map((r) => r.label);
		expect(days).toEqual(["Yesterday", "Today"]);
		const failed = rows.find(
			(r) => r.type === "message" && r.message.local?.status === "failed",
		);
		expect(failed?.type === "message" && failed.mine).toBe(true);
	});

	test("team view: the same thread mirrored; the local message is the agent's", () => {
		const t = sampleThread(NOW, "team");
		expect(t.myId).toBe(SAMPLE_AGENT.id);
		const local = t.messages.find((m) => m.local);
		expect(local?.sender.id).toBe(SAMPLE_AGENT.id);
		// The customer replied after the agent's last message: no "Seen" (web rule).
		expect(t.seenId).toBeNull();
		const s3 = t.messages.find((m) => m.id === "s3");
		expect(s3 && t.isOurs(s3)).toBe(true);
	});
});

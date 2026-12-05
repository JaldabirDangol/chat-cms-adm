import { describe, expect, test } from "bun:test";
import { ApiError } from "#/lib/api/client";
import { CONV, ME, msg } from "./fixtures";
import {
	classifySendError,
	createOutboxItem,
	enqueue,
	markAttemptFailed,
	markFailed,
	markRetry,
	nextPending,
	outboxStorageKey,
	parseOutbox,
	reconcile,
	removeItem,
	serializeOutbox,
	threadView,
} from "./outbox";

const now = new Date("2026-12-05T10:00:00Z");
const me = {
	id: ME,
	name: "Player One",
	avatarUrl: null,
	role: "customer" as const,
};

describe("outbox", () => {
	test("round-trips through storage and drops junk", () => {
		const items = enqueue([], createOutboxItem("hi", "c1", now));
		expect(parseOutbox(serializeOutbox(items))).toEqual(items);
		expect(parseOutbox(null)).toEqual([]);
		expect(parseOutbox("{not json")).toEqual([]);
		expect(parseOutbox(JSON.stringify({ a: 1 }))).toEqual([]);
		expect(
			parseOutbox(JSON.stringify([items[0], { clientId: 5 }, items[0]])),
		).toHaveLength(1);
	});

	test("storage key is per user", () => {
		expect(outboxStorageKey("u1")).not.toBe(outboxStorageKey("u2"));
	});

	test("enqueue is idempotent by clientId and keeps order", () => {
		let items = enqueue([], createOutboxItem("one", "c1", now));
		items = enqueue(items, createOutboxItem("two", "c2", now));
		items = enqueue(items, createOutboxItem("one again", "c1", now));
		expect(items.map((i) => i.body)).toEqual(["one", "two"]);
		expect(nextPending(items)?.clientId).toBe("c1");
	});

	test("transient failure keeps pending and counts attempts", () => {
		let items = [createOutboxItem("hi", "c1", now)];
		items = markAttemptFailed(items, "c1");
		items = markAttemptFailed(items, "c1");
		expect(items[0]?.status).toBe("pending");
		expect(items[0]?.attempts).toBe(2);
	});

	test("permanent failure is skipped by nextPending until retried", () => {
		let items = [
			createOutboxItem("bad", "c1", now),
			createOutboxItem("good", "c2", now),
		];
		items = markFailed(items, "c1", "Too long");
		expect(items[0]?.status).toBe("failed");
		expect(nextPending(items)?.clientId).toBe("c2");
		items = markRetry(items, "c1");
		expect(items[0]).toMatchObject({
			status: "pending",
			attempts: 0,
			error: null,
		});
		expect(removeItem(items, "c1").map((i) => i.clientId)).toEqual(["c2"]);
	});

	test("reconcile removes items confirmed by clientId from me only", () => {
		const items = [
			createOutboxItem("a", "c1", now),
			createOutboxItem("b", "c2", now),
		];
		const mine = msg("m1", "2026-12-05T10:00:01Z", {
			from: ME,
			clientId: "c1",
		});
		const theirs = msg("m2", "2026-12-05T10:00:02Z", { clientId: "c2" });
		expect(reconcile(items, [mine, theirs], ME).map((i) => i.clientId)).toEqual(
			["c2"],
		);
		expect(reconcile(items, [theirs], ME)).toBe(items);
	});

	test("threadView replaces optimistic messages by clientId", () => {
		const items = [
			createOutboxItem("sent", "c1", now),
			createOutboxItem("waiting", "c2", now),
		];
		const confirmed = [
			msg("m1", "2026-12-05T10:00:01Z", {
				from: ME,
				clientId: "c1",
				body: "sent",
			}),
		];
		const view = threadView(confirmed, items, me, CONV);
		expect(view.map((m) => m.body)).toEqual(["sent", "waiting"]);
		expect(view[0]?.local).toBeUndefined();
		expect(view[1]?.local?.status).toBe("pending");
		expect(view[1]?.id).toBe("local:c2");
	});

	test("classifySendError", () => {
		expect(classifySendError(new ApiError(0, "network", "x"))).toBe("retry");
		expect(classifySendError(new ApiError(503, "internal", "x"))).toBe("retry");
		expect(classifySendError(new ApiError(429, "rate_limited", "x"))).toBe(
			"retry",
		);
		expect(classifySendError(new ApiError(401, "unauthorized", "x"))).toBe(
			"reauth",
		);
		expect(classifySendError(new ApiError(422, "validation", "x"))).toBe(
			"fail",
		);
		expect(classifySendError(new ApiError(403, "forbidden", "x"))).toBe("fail");
		expect(classifySendError(new TypeError("boom"))).toBe("retry");
	});
});

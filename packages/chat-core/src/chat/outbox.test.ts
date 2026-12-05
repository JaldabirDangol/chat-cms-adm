import { describe, expect, test } from "bun:test";
import { ApiError } from "../api/client";
import type { Attachment } from "../api/schemas";
import { CONV, ME, msg } from "./fixtures";
import {
	classifySendError,
	createOutboxItem,
	enqueue,
	itemsFor,
	markAttemptFailed,
	markFailed,
	markRetry,
	nextPending,
	outboxStorageKey,
	parseOutbox,
	reconcile,
	removeItem,
	sendInput,
	serializeOutbox,
	threadView,
} from "./outbox";

const photo: Attachment = {
	id: "f0000000-0000-4000-8000-000000000001",
	kind: "image",
	name: "a.png",
	contentType: "image/png",
	size: 10,
	width: 2,
	height: 2,
	url: "/api/attachments/f0000000-0000-4000-8000-000000000001",
};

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

describe("agent outbox (one store, many conversations)", () => {
	const agent = {
		id: "a1",
		name: "Sam",
		avatarUrl: null,
		role: "agent" as const,
	};

	test("conversationId round-trips; customer items have none", () => {
		const a = createOutboxItem("hi", "c1", now, "conv-a");
		const b = createOutboxItem("yo", "c2", now);
		expect(a.conversationId).toBe("conv-a");
		expect("conversationId" in b).toBe(false);
		expect(parseOutbox(serializeOutbox([a, b]))).toEqual([a, b]);
		expect(parseOutbox(JSON.stringify([{ ...a, conversationId: "" }]))).toEqual(
			[],
		);
	});

	test("thread view shows only its own conversation's pending items", () => {
		const items = [
			createOutboxItem("to A", "c1", now, "conv-a"),
			createOutboxItem("to B", "c2", now, "conv-b"),
		];
		expect(itemsFor(items, "conv-b").map((i) => i.body)).toEqual(["to B"]);
		const view = threadView([], items, agent, "conv-a");
		expect(view.map((m) => m.body)).toEqual(["to A"]);
		expect(view[0]?.conversationId).toBe("conv-a");
	});

	test("send order is global oldest-first, so each conversation stays ordered", () => {
		let items = enqueue([], createOutboxItem("A1", "c1", now, "conv-a"));
		items = enqueue(items, createOutboxItem("B1", "c2", now, "conv-b"));
		items = enqueue(items, createOutboxItem("A2", "c3", now, "conv-a"));
		expect(nextPending(items)?.body).toBe("A1");
		items = removeItem(items, "c1");
		expect(nextPending(items)?.body).toBe("B1");
	});

	test("attachments: persisted, rendered locally, sent as ids", () => {
		const item = createOutboxItem("", "c-att", now, undefined, [photo]);
		const restored = parseOutbox(serializeOutbox([item]));
		expect(restored[0]?.attachments).toEqual([photo]);
		expect(sendInput(item)).toEqual({
			body: "",
			clientId: "c-att",
			attachmentIds: [photo.id],
		});
		const plain = createOutboxItem("hi", "c-plain", now);
		expect(sendInput(plain)).toEqual({ body: "hi", clientId: "c-plain" });
		expect("attachments" in plain).toBe(false);
		const [local] = threadView([], [item], me, CONV);
		expect(local?.attachments).toEqual([photo]);
		const [plainLocal] = threadView([], [plain], me, CONV);
		expect(plainLocal?.attachments).toEqual([]);
	});
});

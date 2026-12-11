import { describe, expect, test } from "bun:test";
import type { Message } from "../api/schemas";
import { AGENT, ME, msg } from "./fixtures";
import {
	isAfterMarker,
	newerMarker,
	newestFromOtherSide,
	nextReadMarker,
	seenMessageId,
	unreadFromOtherSide,
} from "./receipts";

const mine = (m: Message) => m.sender.id === ME;
const t = (min: number) => `2026-12-05T10:${String(min).padStart(2, "0")}:00Z`;

// c = customer (ME), a = agent
const c1 = msg("c1", t(0), { from: ME });
const a1 = msg("a1", t(1), { from: AGENT });
const c2 = msg("c2", t(2), { from: ME });
const c3 = msg("c3", t(3), { from: ME });
const a2 = msg("a2", t(4), { from: AGENT });
const list = [c1, a1, c2, c3, a2];

describe("unreadFromOtherSide", () => {
	test("counts the other side's messages after our marker", () => {
		expect(unreadFromOtherSide(list, mine, null)).toBe(2);
		expect(unreadFromOtherSide(list, mine, "older-not-loaded")).toBe(2);
		expect(unreadFromOtherSide(list, mine, "a1")).toBe(1);
		expect(unreadFromOtherSide(list, mine, "c3")).toBe(1);
		expect(unreadFromOtherSide(list, mine, "a2")).toBe(0);
		expect(unreadFromOtherSide([], mine, null)).toBe(0);
	});
});

describe("markers", () => {
	test("isAfterMarker: null and unknown markers count as older", () => {
		expect(isAfterMarker(list, "a1", null)).toBe(true);
		expect(isAfterMarker(list, "a1", "older-not-loaded")).toBe(true);
		expect(isAfterMarker(list, "a1", "a1")).toBe(false);
		expect(isAfterMarker(list, "c2", "a2")).toBe(false);
		expect(isAfterMarker(list, "missing", null)).toBe(false);
	});

	test("newerMarker merges forward only", () => {
		expect(newerMarker(list, null, "c2")).toBe("c2");
		expect(newerMarker(list, "c2", null)).toBe("c2");
		expect(newerMarker(list, "a2", "c2")).toBe("a2");
		expect(newerMarker(list, "c2", "a2")).toBe("a2");
	});

	test("newest message from the other side", () => {
		expect(newestFromOtherSide(list, mine)?.id).toBe("a2");
		expect(newestFromOtherSide([c1, c2], mine)).toBe(null);
	});
});

describe("nextReadMarker (client side, forward only)", () => {
	test("reports the newest other-side message once", () => {
		expect(nextReadMarker(list, mine, null, null)).toBe("a2");
		expect(nextReadMarker(list, mine, "a1", null)).toBe("a2");
		// Already stored on the server.
		expect(nextReadMarker(list, mine, "a2", null)).toBe(null);
		// Already sent by us, server not caught up yet.
		expect(nextReadMarker(list, mine, "a1", "a2")).toBe(null);
	});

	test("never moves backwards", () => {
		// Our own later message moved the server marker past a2's predecessor.
		expect(nextReadMarker([c1, a1, c2], mine, "c2", null)).toBe(null);
		// A stale (older) server marker can't undo a newer sent one.
		expect(nextReadMarker(list, mine, "c1", "a2")).toBe(null);
	});

	test("nothing from the other side → nothing to mark", () => {
		expect(nextReadMarker([c1, c2], mine, null, null)).toBe(null);
	});
});

describe("seenMessageId", () => {
	const agentSees = [c1, a1, c2, c3];

	test("our newest message at or before the other side's marker", () => {
		expect(seenMessageId(agentSees, mine, "c3")).toBe("c3");
		expect(seenMessageId(agentSees, mine, "c2")).toBe("c2");
	});

	test("hidden once the other side replied after it", () => {
		expect(seenMessageId(agentSees, mine, "a1")).toBe(null);
		expect(seenMessageId(list, mine, "a2")).toBe(null);
	});

	test("marker on their own message still marks ours before it", () => {
		// Agent replied (moving its marker to a1), customer then wrote c2, c3;
		// the marker at a1 does not cover c2/c3.
		expect(seenMessageId([c1, a1, c2], mine, "a1")).toBe(null);
		expect(seenMessageId([c1, a1], (m) => m.sender.id === AGENT, "a1")).toBe(
			"a1",
		);
	});

	test("no marker or marker not loaded → nothing", () => {
		expect(seenMessageId(agentSees, mine, null)).toBe(null);
		expect(seenMessageId(agentSees, mine, "unknown")).toBe(null);
	});
});

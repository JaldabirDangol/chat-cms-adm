import { describe, expect, test } from "bun:test";
import {
	applyTypingEvent,
	clearTyping,
	nextExpiry,
	pruneTyping,
	TYPING_EXPIRE_MS,
	TYPING_IDLE_MS,
	TypingSender,
	typingIn,
} from "./typing";

function fakeClock() {
	let now = 0;
	let timers: { at: number; fn: () => void; id: number }[] = [];
	let seq = 0;
	return {
		now: () => now,
		setTimeout: (fn: () => void, ms: number) => {
			const id = ++seq;
			timers.push({ at: now + ms, fn, id });
			return id;
		},
		clearTimeout: (id: unknown) => {
			timers = timers.filter((t) => t.id !== id);
		},
		advance(ms: number) {
			const target = now + ms;
			for (;;) {
				const due = timers
					.filter((t) => t.at <= target)
					.sort((a, b) => a.at - b.at)[0];
				if (!due) break;
				now = due.at;
				timers = timers.filter((t) => t !== due);
				due.fn();
			}
			now = target;
		},
	};
}

describe("TypingSender", () => {
	test("throttles true to once per 3 s while typing continues", () => {
		const clock = fakeClock();
		const sent: boolean[] = [];
		const s = new TypingSender((v) => sent.push(v), clock);
		s.input(true);
		clock.advance(1000);
		s.input(true);
		clock.advance(1000);
		s.input(true);
		expect(sent).toEqual([true]);
		clock.advance(1000);
		s.input(true); // 3 s after the first
		expect(sent).toEqual([true, true]);
	});

	test("false after 4 s idle, once", () => {
		const clock = fakeClock();
		const sent: boolean[] = [];
		const s = new TypingSender((v) => sent.push(v), clock);
		s.input(true);
		clock.advance(TYPING_IDLE_MS - 1);
		expect(sent).toEqual([true]);
		clock.advance(1);
		expect(sent).toEqual([true, false]);
		clock.advance(10_000);
		expect(sent).toEqual([true, false]);
	});

	test("clearing the draft or stop() sends false; never false without true", () => {
		const clock = fakeClock();
		const sent: boolean[] = [];
		const s = new TypingSender((v) => sent.push(v), clock);
		s.stop();
		s.input(false);
		expect(sent).toEqual([]);
		s.input(true);
		s.input(false);
		expect(sent).toEqual([true, false]);
		s.input(true);
		s.stop(); // send / blur
		s.stop();
		expect(sent).toEqual([true, false, true, false]);
	});
});

describe("typing indicators (receiver)", () => {
	const user = { id: "u1", name: "Ann", role: "customer" as const };
	const on = { conversationId: "c1", user, isTyping: true };

	test("shows, refreshes and expires after 6 s", () => {
		let map = applyTypingEvent({}, on, 0);
		expect(typingIn(map, "c1", 1000).map((e) => e.name)).toEqual(["Ann"]);
		expect(typingIn(map, "c1", TYPING_EXPIRE_MS)).toEqual([]);
		map = applyTypingEvent(map, on, 5000); // refreshed
		expect(typingIn(map, "c1", 8000)).toHaveLength(1);
		expect(nextExpiry(map)).toBe(5000 + TYPING_EXPIRE_MS);
		expect(pruneTyping(map, 5000 + TYPING_EXPIRE_MS)).toEqual({});
	});

	test("isTyping false and a message clear it", () => {
		let map = applyTypingEvent({}, on, 0);
		map = applyTypingEvent(map, { ...on, isTyping: false }, 100);
		expect(typingIn(map, "c1", 200)).toEqual([]);
		map = applyTypingEvent(map, on, 300);
		map = clearTyping(map, "c1", "u1");
		expect(map).toEqual({});
	});

	test("scoped per conversation, excludes self, prune keeps identity", () => {
		let map = applyTypingEvent({}, on, 0);
		map = applyTypingEvent(
			map,
			{ conversationId: "c2", user: { ...user, id: "me" }, isTyping: true },
			0,
		);
		expect(typingIn(map, "c2", 10, "me")).toEqual([]);
		expect(typingIn(map, "c1", 10, "me")).toHaveLength(1);
		expect(pruneTyping(map, 10)).toBe(map);
		expect(clearTyping(map, "c9", "x")).toBe(map);
	});
});

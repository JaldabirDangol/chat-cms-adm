import { describe, expect, test } from "bun:test";
import { distance, duration, spring } from "@lqz/design-tokens";
import {
	bezier,
	entrance,
	press,
	REDUCED_FADE_MS,
	shakeSequence,
	shouldAnimateMessage,
	springConfig,
	typingDotDelay,
} from "./presets";

describe("motion presets", () => {
	test("springs and curves come from the tokens", () => {
		expect(springConfig("snappy")).toEqual({ ...spring.snappy });
		expect(springConfig("pop").damping).toBe(12);
		expect(bezier("outQuart")).toEqual([0.25, 1, 0.5, 1]);
	});

	test("press: scale 0.97 with the snappy spring", () => {
		expect(press.scale).toBe(0.97);
		expect(press.spring).toBe("snappy");
	});

	test("send: rises 12 px and grows from 0.96 over base", () => {
		const e = entrance("send");
		expect(e.from).toEqual({
			opacity: 0,
			translateX: 0,
			translateY: 12,
			scale: 0.96,
		});
		expect(e.duration).toBe(duration.base);
	});

	test("incoming: 8 px from the left, 220 ms", () => {
		const e = entrance("incoming");
		expect(e.from.translateX).toBe(-distance.nudge);
		expect(e.duration).toBe(220);
	});

	test("team profile is faster and has no scale entrance", () => {
		const e = entrance("send", { profile: "team" });
		expect(e.duration).toBe(duration.quick);
		expect(e.from.scale).toBe(1);
		expect(entrance("incoming", { profile: "team" }).duration).toBe(
			duration.quick,
		);
	});

	test("reduced motion turns every entrance into a 150 ms crossfade", () => {
		for (const kind of ["send", "incoming", "nudge", "fade"] as const) {
			const e = entrance(kind, { reduced: true });
			expect(e.duration).toBe(REDUCED_FADE_MS);
			expect(e.from).toEqual({
				opacity: 0,
				translateX: 0,
				translateY: 0,
				scale: 1,
			});
		}
	});

	test("no entrance moves further than the token maximum", () => {
		for (const kind of ["send", "incoming", "nudge", "fade"] as const) {
			for (const profile of ["customer", "team"] as const) {
				const { from } = entrance(kind, { profile });
				expect(Math.abs(from.translateX)).toBeLessThanOrEqual(distance.max);
				expect(Math.abs(from.translateY)).toBeLessThanOrEqual(distance.max);
			}
		}
	});

	test("failed shake: two 6 px shakes ending at rest; none when reduced", () => {
		const s = shakeSequence();
		expect(s.offsets).toEqual([6, -6, 6, -6, 0]);
		expect(shakeSequence(true).offsets).toEqual([]);
	});

	test("typing dots are staggered within one period", () => {
		expect([0, 1, 2].map(typingDotDelay)).toEqual([0, 240, 480]);
	});

	test("only new or unsent messages animate", () => {
		const opened = Date.parse("2026-12-06T10:00:00Z");
		expect(
			shouldAnimateMessage({ createdAt: "2026-12-06T09:00:00Z" }, opened),
		).toBe(false);
		expect(
			shouldAnimateMessage({ createdAt: "2026-12-06T10:00:05Z" }, opened),
		).toBe(true);
		expect(
			shouldAnimateMessage(
				{ createdAt: "2026-12-06T09:00:00Z", local: { status: "pending" } },
				opened,
			),
		).toBe(true);
	});
});

import { describe, expect, test } from "bun:test";
import {
	parseSoundPref,
	SOUND_MIN_GAP_MS,
	shouldChime,
	throttleAllows,
} from "./sound";

const looking = {
	fromOther: true,
	hidden: false,
	focused: true,
	inOpenConversation: true,
};

describe("message sound", () => {
	test("never for your own messages", () => {
		expect(shouldChime({ ...looking, fromOther: false, hidden: true })).toBe(
			false,
		);
	});

	test("silent while you're looking at the conversation", () => {
		expect(shouldChime(looking)).toBe(false);
	});

	test("chimes when hidden, unfocused or another conversation", () => {
		expect(shouldChime({ ...looking, hidden: true })).toBe(true);
		expect(shouldChime({ ...looking, focused: false })).toBe(true);
		expect(shouldChime({ ...looking, inOpenConversation: false })).toBe(true);
	});

	test("throttles bursts", () => {
		expect(throttleAllows(null, 0)).toBe(true);
		expect(throttleAllows(1000, 1000 + SOUND_MIN_GAP_MS - 1)).toBe(false);
		expect(throttleAllows(1000, 1000 + SOUND_MIN_GAP_MS)).toBe(true);
	});

	test("preference defaults to on", () => {
		expect(parseSoundPref(null)).toBe(true);
		expect(parseSoundPref("on")).toBe(true);
		expect(parseSoundPref("off")).toBe(false);
	});
});

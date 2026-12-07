import { describe, expect, test } from "bun:test";
import {
	type AlertContext,
	alertPermission,
	CHANNEL_SILENT,
	CHANNEL_SOUND,
	parseSwitch,
	planAlert,
	shouldAsk,
	wantsPush,
} from "./decide";

const base: AlertContext = {
	fromOther: true,
	active: true,
	conversationOpen: true,
	sound: true,
	notifications: true,
	push: false,
};

describe("planAlert", () => {
	test("never for your own message", () => {
		for (const active of [true, false]) {
			expect(planAlert({ ...base, fromOther: false, active })).toEqual({
				kind: "none",
			});
		}
	});

	test("looking at the conversation: chime, no notification", () => {
		expect(planAlert(base)).toEqual({ kind: "inApp", chime: true });
		expect(planAlert({ ...base, sound: false })).toEqual({
			kind: "inApp",
			chime: false,
		});
	});

	test("in the background or on another screen: a notification", () => {
		const expected = {
			kind: "notification",
			channelId: CHANNEL_SOUND,
			sound: true,
		} as const;
		expect(planAlert({ ...base, active: false })).toEqual(expected);
		expect(planAlert({ ...base, conversationOpen: false })).toEqual(expected);
	});

	test("sound off uses the silent channel", () => {
		expect(planAlert({ ...base, active: false, sound: false })).toEqual({
			kind: "notification",
			channelId: CHANNEL_SILENT,
			sound: false,
		});
	});

	test("without notifications: chime on other screens, nothing in the background", () => {
		const off = { ...base, notifications: false, conversationOpen: false };
		expect(planAlert(off)).toEqual({ kind: "inApp", chime: true });
		expect(planAlert({ ...off, active: false })).toEqual({ kind: "none" });
	});
});

test("with push: the server alerts in the background, the app in the foreground", () => {
	const push = { ...base, push: true };
	expect(planAlert({ ...push, active: false })).toEqual({ kind: "none" });
	expect(planAlert(push)).toEqual({ kind: "inApp", chime: true });
	expect(planAlert({ ...push, conversationOpen: false }).kind).toBe(
		"notification",
	);
});

test("wantsPush: signed in, switched on and allowed", () => {
	const s = {
		signedIn: true,
		notifications: true,
		permission: "granted",
	} as const;
	expect(wantsPush(s)).toBe(true);
	expect(wantsPush({ ...s, signedIn: false })).toBe(false);
	expect(wantsPush({ ...s, notifications: false })).toBe(false);
	expect(wantsPush({ ...s, permission: "blocked" })).toBe(false);
	expect(wantsPush({ ...s, permission: "unknown" })).toBeNull();
	// Signed out wins: stop pushes even before the permission is known.
	expect(wantsPush({ ...s, signedIn: false, permission: "unknown" })).toBe(
		false,
	);
});

test("alertPermission", () => {
	expect(alertPermission({ granted: true, canAskAgain: false })).toBe(
		"granted",
	);
	expect(alertPermission({ granted: false, canAskAgain: true })).toBe(
		"askable",
	);
	expect(alertPermission({ granted: false, canAskAgain: false })).toBe(
		"blocked",
	);
});

test("shouldAsk: once, only when the phone can still ask", () => {
	const s = {
		permission: "askable",
		notifications: true,
		askedBefore: false,
	} as const;
	expect(shouldAsk(s)).toBe(true);
	expect(shouldAsk({ ...s, askedBefore: true })).toBe(false);
	expect(shouldAsk({ ...s, notifications: false })).toBe(false);
	for (const permission of ["unknown", "granted", "blocked"] as const) {
		expect(shouldAsk({ ...s, permission })).toBe(false);
	}
});

test("parseSwitch: on by default", () => {
	expect(parseSwitch(null)).toBe(true);
	expect(parseSwitch("on")).toBe(true);
	expect(parseSwitch("off")).toBe(false);
});

import { describe, expect, test } from "bun:test";
import {
	deviceSecurity,
	initialLock,
	LOCK_AFTER_MS,
	type LockState,
	lockReducer,
	unlockMessage,
} from "./lock";

const T = 1_000_000;
const run = (
	state: LockState,
	...events: Parameters<typeof lockReducer>[1][]
) => events.reduce(lockReducer, state);

describe("app lock", () => {
	test("a fresh sign-in starts unlocked; a restored session starts locked", () => {
		expect(lockReducer(initialLock, { type: "start", locked: false })).toEqual({
			locked: false,
			covered: false,
			backgroundSince: null,
		});
		expect(lockReducer(initialLock, { type: "start", locked: true })).toEqual({
			locked: true,
			covered: true,
			backgroundSince: null,
		});
	});

	test("going to the background covers the screen at once", () => {
		const s = run(initialLock, {
			type: "appState",
			state: "background",
			at: T,
		});
		expect(s.covered).toBe(true);
		expect(s.locked).toBe(false);
		expect(s.backgroundSince).toBe(T);
	});

	test("back within 5 minutes: uncovered, not locked", () => {
		const s = run(
			initialLock,
			{ type: "appState", state: "background", at: T },
			{ type: "appState", state: "active", at: T + LOCK_AFTER_MS - 1 },
		);
		expect(s).toEqual({ locked: false, covered: false, backgroundSince: null });
	});

	test("back after 5 minutes or more: locked", () => {
		const s = run(
			initialLock,
			{ type: "appState", state: "background", at: T },
			{ type: "appState", state: "active", at: T + LOCK_AFTER_MS },
		);
		expect(s.locked).toBe(true);
		expect(s.covered).toBe(true);
	});

	test("the clock starts at the first background event (inactive doesn't start it)", () => {
		const s = run(
			initialLock,
			{ type: "appState", state: "inactive", at: T },
			{ type: "appState", state: "background", at: T + 1000 },
			{ type: "appState", state: "background", at: T + 2000 },
			{ type: "appState", state: "active", at: T + 1000 + LOCK_AFTER_MS - 1 },
		);
		expect(s.locked).toBe(false);
	});

	test("inactive → active without background: no lock", () => {
		const s = run(
			initialLock,
			{ type: "appState", state: "inactive", at: T },
			{ type: "appState", state: "active", at: T + LOCK_AFTER_MS * 2 },
		);
		expect(s).toEqual(initialLock);
	});

	test("a locked app stays locked across foreground changes until unlocked", () => {
		const locked = lockReducer(initialLock, { type: "start", locked: true });
		const s = run(
			locked,
			{ type: "appState", state: "background", at: T },
			{ type: "appState", state: "active", at: T + 10 },
		);
		expect(s.locked).toBe(true);
		expect(lockReducer(s, { type: "unlocked" })).toEqual({
			locked: false,
			covered: false,
			backgroundSince: null,
		});
	});

	test("sign out clears everything", () => {
		const s = lockReducer(initialLock, { type: "start", locked: true });
		expect(lockReducer(s, { type: "signedOut" })).toEqual(initialLock);
	});
});

test("device security levels", () => {
	expect(deviceSecurity(null)).toBe("none");
	expect(deviceSecurity(0)).toBe("none");
	expect(deviceSecurity(1)).toBe("passcode");
	expect(deviceSecurity(2)).toBe("biometric");
	expect(deviceSecurity(3)).toBe("biometric");
});

test("unlock messages: cancel is silent", () => {
	expect(unlockMessage({ success: true })).toBeNull();
	expect(unlockMessage({ success: false, error: "user_cancel" })).toBeNull();
	expect(unlockMessage({ success: false, error: "system_cancel" })).toBeNull();
	expect(unlockMessage({ success: false, error: "lockout" })).toContain(
		"Too many attempts",
	);
	expect(unlockMessage({ success: false, error: "not_enrolled" })).toContain(
		"no screen lock",
	);
	expect(unlockMessage({ success: false, error: "unknown" })).toContain(
		"Couldn’t unlock",
	);
});

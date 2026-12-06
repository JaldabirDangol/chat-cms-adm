/**
 * App lock (docs/phases/09-mobile-plan.md §5.7, §8.3b): the team app sees every
 * customer's messages, so after 5 minutes in the background it locks behind the phone's
 * biometrics or passcode. The session stays; only the screen is locked. While the app is
 * not in the foreground a cover hides the screen (app switcher). Pure state machine,
 * tested with bun; src/lock/AppLock.tsx drives it from AppState and
 * expo-local-authentication.
 */

/** Background time after which the app asks to unlock again. */
export const LOCK_AFTER_MS = 5 * 60_000;

export type LockState = {
	locked: boolean;
	/** The cover is up (app not in the foreground, or locked). */
	covered: boolean;
	/** When the app left the foreground; null while in the foreground. */
	backgroundSince: number | null;
};

export type LockEvent =
	/** Signed in (fresh sign-in: unlocked) or restored from storage (cold start: locked). */
	| { type: "start"; locked: boolean }
	| { type: "signedOut" }
	/** AppState changed. `inactive` (iOS switcher) covers but doesn't start the clock. */
	| { type: "appState"; state: string; at: number }
	| { type: "unlocked" };

export const initialLock: LockState = {
	locked: false,
	covered: false,
	backgroundSince: null,
};

export function lockReducer(state: LockState, event: LockEvent): LockState {
	switch (event.type) {
		case "start":
			return {
				locked: event.locked,
				covered: event.locked,
				backgroundSince: null,
			};
		case "signedOut":
			return initialLock;
		case "unlocked":
			return { ...state, locked: false, covered: false };
		case "appState": {
			if (event.state === "active") {
				const away =
					state.backgroundSince === null
						? 0
						: event.at - state.backgroundSince;
				const locked = state.locked || away >= LOCK_AFTER_MS;
				return { locked, covered: locked, backgroundSince: null };
			}
			if (event.state === "background") {
				return {
					...state,
					covered: true,
					backgroundSince: state.backgroundSince ?? event.at,
				};
			}
			if (event.state === "inactive") return { ...state, covered: true };
			return state;
		}
	}
}

/**
 * What the phone can lock with (expo-local-authentication `getEnrolledLevelAsync`):
 * 0 none, 1 passcode / pattern / PIN, 2 weak biometrics, 3 strong biometrics.
 */
export type DeviceSecurity = "none" | "passcode" | "biometric";

export function deviceSecurity(level: number | null): DeviceSecurity {
	if (level === null || level <= 0) return "none";
	return level === 1 ? "passcode" : "biometric";
}

/** Outcome of an unlock attempt (`authenticateAsync` result). */
export type UnlockResult =
	| { success: true }
	| { success: false; error: string; warning?: string };

/** Text under the unlock button after an attempt, or null (cancelled by the user: say nothing). */
export function unlockMessage(result: UnlockResult): string | null {
	if (result.success) return null;
	switch (result.error) {
		case "user_cancel":
		case "system_cancel":
		case "app_cancel":
			return null;
		case "lockout":
			return "Too many attempts. Try again in a moment, or use your phone’s passcode.";
		case "not_enrolled":
		case "passcode_not_set":
			return "This phone has no screen lock set up.";
		default:
			return "Couldn’t unlock. Please try again.";
	}
}

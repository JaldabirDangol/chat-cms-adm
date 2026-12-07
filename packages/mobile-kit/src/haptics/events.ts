/**
 * One map of app event → haptic, so both apps feel the same
 * (docs/phases/09-mobile-plan.md §8.3, §8.3b). Haptics are rare on purpose: most
 * interactions have none. Pure: the device call is injected (`native.ts` uses expo-haptics).
 */

export type Haptic =
	| { kind: "impact"; style: "light" | "medium" }
	| { kind: "notification"; type: "success" | "warning" | "error" }
	| { kind: "selection" };

export const HAPTICS = {
	/** A message was sent. */
	send: { kind: "impact", style: "light" },
	/** A message arrived while the app is open. */
	receive: { kind: "impact", style: "medium" },
	/** A message failed to send. */
	sendFailed: { kind: "notification", type: "error" },
	/** Tab, chip, toggle or "scroll to latest". */
	select: { kind: "selection" },
	/** A drag crossed its threshold (pull to refresh, swipe action). */
	threshold: { kind: "selection" },
	/** A swipe action or drop committed. */
	commit: { kind: "impact", style: "light" },
	/** Long-press lifted something (message, chip). */
	lift: { kind: "impact", style: "medium" },
	/** Image viewer closed. */
	dismiss: { kind: "impact", style: "light" },
	/** All uploads finished, signed in, unlocked. */
	success: { kind: "notification", type: "success" },
	/** A destructive or risky action was confirmed (e.g. mark as scammer). */
	warning: { kind: "notification", type: "warning" },
	/** Something failed (an upload, a request the user started). */
	error: { kind: "notification", type: "error" },
} as const satisfies Record<string, Haptic>;

export type HapticEvent = keyof typeof HAPTICS;

/** What actually buzzes the device. */
export type HapticDriver = (haptic: Haptic) => Promise<void> | void;

export type Haptics = {
	/** Fire and forget; never throws (a phone without a motor just stays still). */
	play(event: HapticEvent): void;
};

/**
 * `enabled` is read on every call, so a settings toggle takes effect immediately.
 * Errors from the driver (no vibrator, module missing in a test build) are swallowed.
 */
export function createHaptics(
	driver: HapticDriver,
	enabled: () => boolean = () => true,
): Haptics {
	return {
		play(event) {
			if (!enabled()) return;
			try {
				const result = driver(HAPTICS[event]);
				if (result && typeof result.catch === "function") {
					result.catch(() => {});
				}
			} catch {
				// No haptics on this device.
			}
		},
	};
}

/** A Haptics that does nothing (tests, previews, haptics switched off). */
export const silentHaptics: Haptics = { play() {} };

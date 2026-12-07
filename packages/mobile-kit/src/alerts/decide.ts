/**
 * What a new message does on the phone (docs/phases/09-mobile-plan.md §5.4, §7): a chime
 * and a buzz when the person is looking at the conversation, a system notification when
 * they are elsewhere. Exactly one sound either way. Pure, tested with bun; `native.ts`
 * carries it out with expo-audio and expo-notifications.
 */

/** Android channels: the sound belongs to the channel, so "sound off" needs its own. */
export const CHANNEL_SOUND = "messages";
export const CHANNEL_SILENT = "messages-silent";

export type AlertContext = {
	/** The message is from the other side (nothing ever alerts for your own). */
	fromOther: boolean;
	/** The app is in the foreground. */
	active: boolean;
	/** The message's conversation is the screen in front. */
	conversationOpen: boolean;
	/** The sound switch. */
	sound: boolean;
	/** The notifications switch is on and the phone allows notifications. */
	notifications: boolean;
	/** The server pushes to this phone (docs/api/push-v1.md). */
	push: boolean;
};

export type AlertPlan =
	| { kind: "none" }
	| { kind: "inApp"; chime: boolean }
	| { kind: "notification"; channelId: string; sound: boolean };

export function planAlert(c: AlertContext): AlertPlan {
	if (!c.fromOther) return { kind: "none" };
	if (c.active && c.conversationOpen) return { kind: "inApp", chime: c.sound };
	// In the background the push shows it; a local one too would alert twice.
	if (!c.active && c.push) return { kind: "none" };
	if (c.notifications) {
		return {
			kind: "notification",
			channelId: c.sound ? CHANNEL_SOUND : CHANNEL_SILENT,
			sound: c.sound,
		};
	}
	// On another screen without notifications: still audible while the app is open.
	return c.active ? { kind: "inApp", chime: c.sound } : { kind: "none" };
}

/** Whether the phone lets the app notify: allowed, can still be asked, or only in settings. */
export type AlertPermission = "unknown" | "granted" | "askable" | "blocked";

export function alertPermission(p: {
	granted: boolean;
	canAskAgain: boolean;
}): AlertPermission {
	if (p.granted) return "granted";
	return p.canAskAgain ? "askable" : "blocked";
}

/** Ask on our own at most once (customers: after the first sent message), never on launch. */
export function shouldAsk(s: {
	permission: AlertPermission;
	notifications: boolean;
	askedBefore: boolean;
}): boolean {
	return s.permission === "askable" && s.notifications && !s.askedBefore;
}

/**
 * Whether the server should push to this phone; null while the phone's permission isn't
 * known yet (leave things as they are).
 */
export function wantsPush(s: {
	signedIn: boolean;
	notifications: boolean;
	permission: AlertPermission;
}): boolean | null {
	if (!s.signedIn || !s.notifications) return false;
	if (s.permission === "unknown") return null;
	return s.permission === "granted";
}

/** Stored switches are on unless explicitly turned off. */
export function parseSwitch(raw: string | null): boolean {
	return raw !== "off";
}

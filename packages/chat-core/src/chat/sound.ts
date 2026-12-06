/**
 * Message sound, Messenger / Business Suite style: a short two-note chime
 * synthesized with Web Audio (no audio file, no dependency). Browsers only
 * allow audio after a user gesture, so the AudioContext is created/resumed on
 * the first pointer or key press; before that, sounds are silently skipped.
 */

export const SOUND_STORAGE_KEY = "lqz.sound.v1";
/** At most one chime per this many ms (a burst of messages = one sound). */
export const SOUND_MIN_GAP_MS = 1200;

export type SoundContext = {
	/** The message is from the other side (never chime for your own). */
	fromOther: boolean;
	/** document.visibilityState === "hidden". */
	hidden: boolean;
	/** document.hasFocus(). */
	focused: boolean;
	/** The message belongs to the conversation on screen (always true for customers). */
	inOpenConversation: boolean;
};

/**
 * Chime unless the person is already looking at it: tab visible, window
 * focused and the conversation open.
 */
export function shouldChime(c: SoundContext): boolean {
	if (!c.fromOther) return false;
	return c.hidden || !c.focused || !c.inOpenConversation;
}

/**
 * Customers: chime for every message from the team, whatever page or tab
 * state (owner's request — they may be reading something else on the site).
 */
export function shouldChimeAlways(c: Pick<SoundContext, "fromOther">): boolean {
	return c.fromOther;
}

/** Peak gain of the default (agent inbox) chime. */
export const CHIME_GAIN_SOFT = 0.12;
/** Customer site: clearly louder, still short (owner's request). */
export const CHIME_GAIN_LOUD = 0.5;

/** Throttle: whether a chime at `now` may play after one at `last`. */
export function throttleAllows(last: number | null, now: number): boolean {
	return last === null || now - last >= SOUND_MIN_GAP_MS;
}

/** Stored preference: on unless explicitly turned off. */
export function parseSoundPref(raw: string | null): boolean {
	return raw !== "off";
}

// --- Browser side ------------------------------------------------------------

type AudioCtor = typeof AudioContext;
let ctx: AudioContext | null = null;
let lastPlayed: number | null = null;
let unlockInstalled = false;

function audioCtor(): AudioCtor | null {
	if (typeof window === "undefined") return null;
	const w = window as unknown as { webkitAudioContext?: AudioCtor };
	return window.AudioContext ?? w.webkitAudioContext ?? null;
}

/** Prepare audio on the first user gesture (autoplay policy). Safe to call often. */
export function installSoundUnlock(): void {
	if (unlockInstalled || !audioCtor()) return;
	unlockInstalled = true;
	const unlock = () => {
		const Ctor = audioCtor();
		if (!Ctor) return;
		ctx ??= new Ctor();
		if (ctx.state === "suspended") void ctx.resume();
		window.removeEventListener("pointerdown", unlock, true);
		window.removeEventListener("keydown", unlock, true);
	};
	window.addEventListener("pointerdown", unlock, true);
	window.addEventListener("keydown", unlock, true);
}

/**
 * Two sine notes (E6 → A6), ~0.35 s. `gain` is the peak level (0–1); the loud
 * variant also lengthens the tail a little so it is noticed.
 */
export function playChime(gain = CHIME_GAIN_SOFT, now = Date.now()): boolean {
	if (!ctx || ctx.state !== "running") return false;
	if (!throttleAllows(lastPlayed, now)) return false;
	lastPlayed = now;
	const t0 = ctx.currentTime + 0.01;
	const notes: [number, number][] = [
		[1318.5, 0],
		[1760, 0.11],
	];
	for (const [freq, offset] of notes) {
		const osc = ctx.createOscillator();
		const g = ctx.createGain();
		osc.type = "sine";
		osc.frequency.value = freq;
		const start = t0 + offset;
		const peak = Math.min(Math.max(gain, 0.001), 1);
		const tail = peak > CHIME_GAIN_SOFT ? 0.34 : 0.24;
		g.gain.setValueAtTime(0.0001, start);
		g.gain.exponentialRampToValueAtTime(peak, start + 0.015);
		g.gain.exponentialRampToValueAtTime(0.0001, start + tail);
		osc.connect(g).connect(ctx.destination);
		osc.start(start);
		osc.stop(start + tail + 0.02);
	}
	return true;
}

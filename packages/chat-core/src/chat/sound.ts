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

/** Two soft sine notes (E6 → A6), ~0.35 s, quiet. */
export function playChime(now = Date.now()): boolean {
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
		const gain = ctx.createGain();
		osc.type = "sine";
		osc.frequency.value = freq;
		const start = t0 + offset;
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.exponentialRampToValueAtTime(0.12, start + 0.015);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
		osc.connect(gain).connect(ctx.destination);
		osc.start(start);
		osc.stop(start + 0.26);
	}
	return true;
}

import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
	installSoundUnlock,
	parseSoundPref,
	playChime,
	SOUND_STORAGE_KEY,
	type SoundContext,
	shouldChime,
} from "./sound";

const listeners = new Set<() => void>();

function read(): boolean {
	try {
		return parseSoundPref(localStorage.getItem(SOUND_STORAGE_KEY));
	} catch {
		return true;
	}
}

function subscribe(fn: () => void) {
	listeners.add(fn);
	const onStorage = (e: StorageEvent) => {
		if (e.key === SOUND_STORAGE_KEY) fn();
	};
	window.addEventListener("storage", onStorage);
	return () => {
		listeners.delete(fn);
		window.removeEventListener("storage", onStorage);
	};
}

/**
 * New-message sound with a remembered on/off switch (per browser, shared
 * across tabs). `chime(fromOther, inOpenConversation)` decides from the
 * current tab state whether to play.
 */
export function useSound() {
	const enabled = useSyncExternalStore(subscribe, read, () => true);

	useEffect(() => installSoundUnlock(), []);

	const setEnabled = useCallback((on: boolean) => {
		try {
			localStorage.setItem(SOUND_STORAGE_KEY, on ? "on" : "off");
		} catch {
			// Private mode: the switch still works for this page via listeners.
		}
		for (const fn of listeners) fn();
	}, []);

	const chime = useCallback((ctx: Omit<SoundContext, "hidden" | "focused">) => {
		if (!read()) return;
		const full: SoundContext = {
			...ctx,
			hidden: document.visibilityState === "hidden",
			focused: document.hasFocus(),
		};
		if (shouldChime(full)) playChime();
	}, []);

	return { enabled, setEnabled, chime };
}

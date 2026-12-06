import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

function subscribe(fn: () => void) {
	const sub = AppState.addEventListener("change", fn);
	return () => sub.remove();
}

/** The app is in the foreground (the phone's equivalent of a visible tab). */
export function useAppActive(): boolean {
	return useSyncExternalStore(
		subscribe,
		() => AppState.currentState === "active",
		() => true,
	);
}

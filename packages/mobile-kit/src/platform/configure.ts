import type { KeyValueStorage } from "@lqz/chat-core/platform";
import { configurePlatform } from "@lqz/chat-core/platform";
import NetInfo from "@react-native-community/netinfo";
import { randomUUID } from "expo-crypto";
import { AppState } from "react-native";
import {
	createNativePlatform,
	type NativeWebSocketConstructor,
	type NetworkSource,
} from "./nativePlatform";

export type ConfigureOptions = {
	/** Absolute API origin ("http://localhost:8080" in dev with `adb reverse`). */
	apiBase: string;
	/** Current session token from memory (loaded from SecureStore at startup), or null. */
	getToken: () => string | null;
	/** Durable outbox storage; null or omitted = in memory. */
	storage?: KeyValueStorage | null;
	/** `X-Client` header value (`clientHeaderValue`). */
	client?: string;
};

let network: NetworkSource | null = null;

/** NetInfo, with the last state cached so `isConnected()` can answer synchronously. */
function netInfoSource(): NetworkSource {
	if (network) return network;
	let connected: boolean | null = null;
	const listeners = new Set<(c: boolean | null) => void>();
	// One NetInfo subscription for the app's lifetime; it reports the initial state too.
	NetInfo.addEventListener((state) => {
		connected = state.isConnected;
		for (const l of listeners) l(connected);
	});
	network = {
		isConnected: () => connected,
		subscribe(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
	return network;
}

/**
 * Point chat-core at the API with bearer auth, NetInfo, AppState, expo-crypto UUIDs and
 * React Native's WebSocket (which takes headers). Call once at startup, before any query.
 */
export function configureNativePlatform(opts: ConfigureOptions): void {
	configurePlatform(
		createNativePlatform({
			apiBase: opts.apiBase,
			getToken: opts.getToken,
			storage: opts.storage,
			client: opts.client,
			network: netInfoSource(),
			appState: {
				current: () => AppState.currentState,
				subscribe(listener) {
					const sub = AppState.addEventListener("change", listener);
					return () => sub.remove();
				},
			},
			WebSocket: WebSocket as unknown as NativeWebSocketConstructor,
			uuid: randomUUID,
		}),
	);
}

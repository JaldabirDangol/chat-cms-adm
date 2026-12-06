import { configureNativePlatform } from "@lqz/mobile-kit/platform";
import { API_URL, CLIENT_HEADER } from "./config";
import { appStorage } from "./storage";

/**
 * Session token in memory. SessionProvider loads it from SecureStore at startup and sets
 * it here on every sign-in and sign-out; chat-core reads it for each request, the socket
 * handshake and private images.
 */
let token: string | null = null;

export function setSessionToken(next: string | null): void {
	token = next;
}

export function getSessionToken(): string | null {
	return token;
}

/** Point chat-core at the API: bearer token, X-Client, NetInfo, AppState, durable outbox. */
export function setupPlatform(): void {
	configureNativePlatform({
		apiBase: API_URL,
		getToken: () => token,
		storage: appStorage,
		client: CLIENT_HEADER,
	});
}

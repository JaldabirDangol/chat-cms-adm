/**
 * chat-core's `ChatPlatform` for the React Native apps (docs/phases/09-mobile-plan.md §4,
 * §5.1). Everything device-specific is injected, so this file has no React Native import
 * and is tested with bun; `configure.ts` wires the real modules.
 *
 * - API at an absolute address, no cookies (`credentials: "omit"`), the session token as
 *   `Authorization: Bearer …` on every request and on the WebSocket handshake
 *   (docs/api/chat-v1.md "Auth": bearer-only requests skip the Origin check).
 * - Online/offline from the network module, "visible" when the app returns to the
 *   foreground (the socket reconnects and the thread catches up).
 * - One process, so no cross-tab sync.
 */
import {
	type ChatPlatform,
	type KeyValueStorage,
	type PlatformEvents,
	socketUrlFor,
} from "@lqz/chat-core/platform";

/** React Native's WebSocket: a third argument carries request headers. */
export type NativeWebSocketConstructor = new (
	url: string,
	protocols?: string | string[] | null,
	options?: { headers: Record<string, string> } | null,
) => WebSocket;

/** The network module (NetInfo), reduced to what the platform needs. */
export type NetworkSource = {
	/** Last known state; null while unknown (treated as online, like `navigator.onLine`). */
	isConnected(): boolean | null;
	/** Called on every change; returns an unsubscribe function. */
	subscribe(listener: (connected: boolean | null) => void): () => void;
};

/** The app lifecycle module (AppState), reduced to what the platform needs. */
export type AppStateSource = {
	/** "active", "background", "inactive", … */
	current(): string | null | undefined;
	subscribe(listener: (state: string) => void): () => void;
};

export type NativePlatformOptions = {
	/** Absolute API origin, e.g. "http://localhost:8080" (dev) or "https://<domain>". */
	apiBase: string;
	/**
	 * The current session token, or null when signed out. Synchronous: the app reads it
	 * from SecureStore once at startup and keeps it in memory.
	 */
	getToken: () => string | null;
	network: NetworkSource;
	appState: AppStateSource;
	WebSocket: NativeWebSocketConstructor;
	uuid: () => string;
	/** Durable outbox storage; null keeps the outbox in memory. */
	storage?: KeyValueStorage | null;
	/**
	 * Sent as `X-Client` on every request and the socket handshake
	 * (`lqz-mobile/1.2.0 (android)`, see `clientHeaderValue`; plan §5.3). Omit for none.
	 */
	client?: string;
};

/** "http://localhost:8080/" → "http://localhost:8080". Rejects anything but http(s). */
export function normalizeApiBase(apiBase: string): string {
	let url: URL;
	try {
		url = new URL(apiBase);
	} catch {
		throw new Error(`apiBase must be an absolute URL, got "${apiBase}"`);
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") {
		throw new Error(`apiBase must be http(s), got "${apiBase}"`);
	}
	if (url.search || url.hash) {
		throw new Error(`apiBase must not have a query or hash: "${apiBase}"`);
	}
	return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}

/** `{ Authorization: "Bearer …" }`, or no header when signed out. */
export function bearerHeaders(token: string | null): Record<string, string> {
	const t = token?.trim();
	return t ? { Authorization: `Bearer ${t}` } : {};
}

/** What the app tells the API about itself in `X-Client` (docs/phases/09-mobile-plan.md §5.3). */
export type ClientInfo = {
	/**
	 * Product name. Both apps send "lqz-mobile": the API skips the Origin check only for
	 * cookieless requests whose X-Client starts with `lqz-mobile/` (DECISIONS 2026-12-06).
	 */
	app: string;
	/** The app's version, x.y.z. */
	version: string;
	/** "android", "ios", … */
	platform: string;
	/** Which app, when it isn't the customer app: "team" → `(android; team)`. */
	variant?: string;
};

/**
 * `lqz-mobile/1.2.0 (android)`, or `lqz-mobile/1.2.0 (android; team)` with a variant.
 * Characters outside a header-safe set are dropped.
 */
export function clientHeaderValue({
	app,
	version,
	platform,
	variant,
}: ClientInfo): string {
	const clean = (s: string, fallback: string) =>
		s.replace(/[^A-Za-z0-9._+-]/g, "").slice(0, 40) || fallback;
	const extra = variant ? clean(variant, "") : "";
	return `${clean(app, "app")}/${clean(version, "0.0.0")} (${clean(platform, "unknown")}${extra ? `; ${extra}` : ""})`;
}

export function createNativePlatform(
	opts: NativePlatformOptions,
): ChatPlatform {
	const apiBase = normalizeApiBase(opts.apiBase);
	const client: Record<string, string> = opts.client
		? { "X-Client": opts.client }
		: {};
	const authHeaders = () => ({ ...client, ...bearerHeaders(opts.getToken()) });
	const isOnline = () => opts.network.isConnected() !== false;

	return {
		apiBase,
		credentials: "omit",
		authHeaders,
		socketUrl: () => socketUrlFor(apiBase),
		createSocket: (url) =>
			new opts.WebSocket(url, null, { headers: authHeaders() }),
		isOnline,
		isVisible: () => opts.appState.current() === "active",
		subscribe(events: PlatformEvents) {
			const offs: (() => void)[] = [];
			if (events.online || events.offline) {
				let online = isOnline();
				offs.push(
					opts.network.subscribe((connected) => {
						const now = connected !== false;
						if (now === online) return;
						online = now;
						if (now) events.online?.();
						else events.offline?.();
					}),
				);
			}
			if (events.visible) {
				let active = opts.appState.current() === "active";
				offs.push(
					opts.appState.subscribe((state) => {
						const now = state === "active";
						if (now && !active) events.visible?.();
						active = now;
					}),
				);
			}
			// `focus` is a browser window signal; apps report foregrounding as `visible`.
			return () => {
				for (const off of offs) off();
			};
		},
		onStorageChange: () => () => {},
		storage: () => opts.storage ?? null,
		uuid: opts.uuid,
	};
}

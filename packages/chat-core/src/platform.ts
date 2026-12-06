/**
 * The few things chat-core needs from its host that differ between a browser and the
 * React Native apps (docs/phases/09-mobile-plan.md §4).
 *
 * The defaults are exactly the browser behaviour web and admin always had: same-origin
 * `/api` with the session cookie, a socket to this page's host, `online`/`offline`/
 * visibility events, localStorage, crypto UUIDs. The apps call `configurePlatform()` once
 * at startup with their own versions (API address, bearer header, NetInfo, AppState,
 * MMKV, …).
 *
 * This is the only chat-core module (besides the web-only ones listed in
 * portability.test.ts) allowed to touch browser globals.
 */

/** The part of `Storage` the outbox uses. MMKV and localStorage both fit. */
export type KeyValueStorage = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
};

/** A file to upload: a browser Blob/File, or React Native's `{ uri, name, type }`. */
export type UploadFile = Blob | NativeFile;
export type NativeFile = { uri: string; name: string; type: string };

/** Host signals; each callback is optional. */
export type PlatformEvents = {
	/** The device has a network connection again. */
	online?: () => void;
	/** The device lost its network connection. */
	offline?: () => void;
	/** The page/app is visible to the user again (tab shown, app foregrounded). */
	visible?: () => void;
	/** The window gained focus (browsers only; apps report `visible`). */
	focus?: () => void;
};

export type ChatPlatform = {
	/** Prefix for `/api/...` paths. "" = same origin (browsers). */
	apiBase: string;
	/** `fetch` credentials: "same-origin" sends the session cookie; the apps use "omit". */
	credentials: RequestCredentials;
	/** Extra headers for every API request and the socket (the apps' bearer token). */
	authHeaders(): Record<string, string>;
	/** Full `ws(s)://…/api/ws` address. */
	socketUrl(): string;
	/** Open the WebSocket (the apps pass the auth header, which browsers can't). */
	createSocket(url: string): WebSocket;
	/** Best current guess whether the device is online. */
	isOnline(): boolean;
	/** Whether the page/app is in front of the user now. */
	isVisible(): boolean;
	/** Subscribe to host signals. Returns an unsubscribe function. */
	subscribe(events: PlatformEvents): () => void;
	/** Calls back when another tab changed `key` (browsers only). */
	onStorageChange(
		key: string,
		callback: (value: string | null) => void,
	): () => void;
	/** Durable storage for the outbox, or null to keep it in memory only. */
	storage(): KeyValueStorage | null;
	/** RFC 4122 v4 UUID (message clientIds). */
	uuid(): string;
};

const hasWindow = () =>
	typeof window !== "undefined" &&
	typeof window.addEventListener === "function";

/** Same-origin WebSocket URL: ws:// on http, wss:// on https. */
export function socketUrl(loc: Pick<Location, "protocol" | "host">): string {
	const proto = loc.protocol === "https:" ? "wss:" : "ws:";
	return `${proto}//${loc.host}/api/ws`;
}

/** WebSocket URL for an API at `apiBase` ("http://localhost:8080" → "ws://localhost:8080/api/ws"). */
export function socketUrlFor(apiBase: string): string {
	const url = new URL(apiBase);
	return socketUrl({ protocol: url.protocol, host: url.host });
}

/** RFC 4122 v4 UUID from `crypto`; falls back to getRandomValues outside secure contexts. */
export function cryptoUuid(): string {
	if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
	return uuidFromBytes(crypto.getRandomValues(new Uint8Array(16)));
}

/** Format 16 random bytes as a v4 UUID (sets the version and variant bits). */
export function uuidFromBytes(bytes: Uint8Array): string {
	const b = Uint8Array.from(bytes);
	b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
	b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
	const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** The browser behaviour web and admin always had. */
export const browserPlatform: ChatPlatform = {
	apiBase: "",
	credentials: "same-origin",
	authHeaders: () => ({}),
	socketUrl: () => socketUrl(window.location),
	createSocket: (url) => new WebSocket(url),
	isOnline: () =>
		typeof navigator === "undefined" || navigator.onLine !== false,
	isVisible: () =>
		typeof document === "undefined" || document.visibilityState === "visible",
	subscribe(events) {
		if (!hasWindow()) return () => {};
		const onVisibility = () => {
			if (document.visibilityState === "visible") events.visible?.();
		};
		const listeners: [EventTarget, string, () => void][] = [];
		if (events.online) listeners.push([window, "online", events.online]);
		if (events.offline) listeners.push([window, "offline", events.offline]);
		if (events.focus) listeners.push([window, "focus", events.focus]);
		if (events.visible)
			listeners.push([document, "visibilitychange", onVisibility]);
		for (const [target, type, fn] of listeners)
			target.addEventListener(type, fn);
		return () => {
			for (const [target, type, fn] of listeners)
				target.removeEventListener(type, fn);
		};
	},
	onStorageChange(key, callback) {
		if (!hasWindow()) return () => {};
		const onStorage = (e: StorageEvent) => {
			if (e.key === key) callback(e.newValue);
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	},
	storage() {
		try {
			return typeof window !== "undefined" ? window.localStorage : null;
		} catch {
			return null;
		}
	},
	uuid: cryptoUuid,
};

let current: ChatPlatform = browserPlatform;

/** Replace parts of the platform (the apps, at startup). Unset parts stay browser defaults. */
export function configurePlatform(overrides: Partial<ChatPlatform>): void {
	current = { ...browserPlatform, ...overrides };
}

/** Back to the browser defaults (tests). */
export function resetPlatform(): void {
	current = browserPlatform;
}

export function getPlatform(): ChatPlatform {
	return current;
}

/** `apiBase` + path. */
export function apiUrl(path: string): string {
	return `${current.apiBase}${path}`;
}

/** An abort error callers can recognise by `name` (Hermes has no DOMException). */
export function abortError(): Error {
	if (typeof DOMException === "function") {
		return new DOMException("Aborted", "AbortError");
	}
	const e = new Error("Aborted");
	e.name = "AbortError";
	return e;
}

export function isAbortError(e: unknown): boolean {
	return (
		typeof e === "object" &&
		e !== null &&
		(e as { name?: unknown }).name === "AbortError"
	);
}

/** Append a file part; React Native's FormData takes `{ uri, name, type }`. */
export function appendFile(
	form: FormData,
	field: string,
	file: UploadFile,
	name: string,
): void {
	if (isNativeFile(file)) {
		// RN's FormData reads the object; its DOM typing only knows Blob.
		form.append(field, {
			uri: file.uri,
			name: file.name || name,
			type: file.type,
		} as unknown as Blob);
	} else {
		form.append(field, file, name);
	}
}

export function isNativeFile(file: UploadFile): file is NativeFile {
	return (
		typeof file === "object" &&
		file !== null &&
		"uri" in file &&
		typeof (file as NativeFile).uri === "string"
	);
}

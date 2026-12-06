import { afterEach, describe, expect, test } from "bun:test";
import { apiFetch } from "@lqz/chat-core/api/client";
import {
	apiUrl,
	configurePlatform,
	getPlatform,
	resetPlatform,
} from "@lqz/chat-core/platform";
import { attachmentSource, avatarSource } from "../chat/attachments";
import {
	bearerHeaders,
	clientHeaderValue,
	createNativePlatform,
	type NativePlatformOptions,
	normalizeApiBase,
} from "./nativePlatform";

/** Hand-driven NetInfo and AppState. */
function fakes(initial: { connected?: boolean | null; app?: string } = {}) {
	let connected = initial.connected ?? true;
	let app = initial.app ?? "active";
	const net = new Set<(c: boolean | null) => void>();
	const states = new Set<(s: string) => void>();
	const sockets: { url: string; protocols: unknown; options: unknown }[] = [];
	let token: string | null = "tok_123";
	const options: NativePlatformOptions = {
		apiBase: "http://localhost:8080/",
		getToken: () => token,
		network: {
			isConnected: () => connected,
			subscribe(l) {
				net.add(l);
				return () => net.delete(l);
			},
		},
		appState: {
			current: () => app,
			subscribe(l) {
				states.add(l);
				return () => states.delete(l);
			},
		},
		WebSocket: class {
			constructor(url: string, protocols?: unknown, options?: unknown) {
				sockets.push({ url, protocols, options });
			}
		} as unknown as NativePlatformOptions["WebSocket"],
		uuid: () => "uuid-1",
	};
	return {
		options,
		sockets,
		setToken: (t: string | null) => {
			token = t;
		},
		setNetwork(c: boolean | null) {
			connected = c as boolean;
			for (const l of net) l(c);
		},
		setApp(s: string) {
			app = s;
			for (const l of states) l(s);
		},
		listeners: () => net.size + states.size,
	};
}

afterEach(() => resetPlatform());

describe("normalizeApiBase", () => {
	test("strips trailing slashes, keeps a path prefix", () => {
		expect(normalizeApiBase("http://localhost:8080/")).toBe(
			"http://localhost:8080",
		);
		expect(normalizeApiBase("https://example.com/base//")).toBe(
			"https://example.com/base",
		);
	});

	test("rejects relative, non-http and query URLs", () => {
		expect(() => normalizeApiBase("/api")).toThrow();
		expect(() => normalizeApiBase("ws://localhost:8080")).toThrow();
		expect(() => normalizeApiBase("http://x.test/?a=1")).toThrow();
	});
});

describe("bearerHeaders", () => {
	test("Bearer header only with a token", () => {
		expect(bearerHeaders("abc")).toEqual({ Authorization: "Bearer abc" });
		expect(bearerHeaders(null)).toEqual({});
		expect(bearerHeaders("  ")).toEqual({});
	});
});

describe("clientHeaderValue", () => {
	test("app/version (platform)", () => {
		expect(
			clientHeaderValue({
				app: "lqz-mobile",
				version: "1.2.0",
				platform: "android",
			}),
		).toBe("lqz-mobile/1.2.0 (android)");
	});

	test("a variant names the team app; it still starts with lqz-mobile/", () => {
		const v = clientHeaderValue({
			app: "lqz-mobile",
			version: "1.0.0",
			platform: "android",
			variant: "team",
		});
		expect(v).toBe("lqz-mobile/1.0.0 (android; team)");
		expect(v.startsWith("lqz-mobile/")).toBe(true);
		expect(
			clientHeaderValue({
				app: "lqz-mobile",
				version: "1.0.0",
				platform: "android",
				variant: "; \r\n",
			}),
		).toBe("lqz-mobile/1.0.0 (android)");
	});

	test("drops characters that don't belong in a header, never empty", () => {
		expect(
			clientHeaderValue({
				app: "lqz mobile\r\n",
				version: "",
				platform: "i(os)",
			}),
		).toBe("lqzmobile/0.0.0 (ios)");
		expect(clientHeaderValue({ app: "", version: "1", platform: "" })).toBe(
			"app/1 (unknown)",
		);
	});
});

describe("createNativePlatform", () => {
	test("X-Client on every request and the socket, with or without a token", () => {
		const f = fakes();
		const p = createNativePlatform({
			...f.options,
			client: "lqz-mobile/1.0.0 (android)",
		});
		expect(p.authHeaders()).toEqual({
			"X-Client": "lqz-mobile/1.0.0 (android)",
			Authorization: "Bearer tok_123",
		});
		p.createSocket(p.socketUrl());
		expect(f.sockets[0]?.options).toEqual({
			headers: {
				"X-Client": "lqz-mobile/1.0.0 (android)",
				Authorization: "Bearer tok_123",
			},
		});
		f.setToken(null);
		expect(p.authHeaders()).toEqual({
			"X-Client": "lqz-mobile/1.0.0 (android)",
		});
	});

	test("absolute API, no cookies, bearer from the getter on every call", () => {
		const f = fakes();
		const p = createNativePlatform(f.options);
		expect(p.apiBase).toBe("http://localhost:8080");
		expect(p.credentials).toBe("omit");
		expect(p.authHeaders()).toEqual({ Authorization: "Bearer tok_123" });
		f.setToken(null);
		expect(p.authHeaders()).toEqual({});
	});

	test("socket: ws(s) URL from the API base, headers in the third argument", () => {
		const f = fakes();
		const p = createNativePlatform(f.options);
		expect(p.socketUrl()).toBe("ws://localhost:8080/api/ws");
		p.createSocket(p.socketUrl());
		expect(f.sockets).toEqual([
			{
				url: "ws://localhost:8080/api/ws",
				protocols: null,
				options: { headers: { Authorization: "Bearer tok_123" } },
			},
		]);
		const https = createNativePlatform({
			...f.options,
			apiBase: "https://lqz.example",
		});
		expect(https.socketUrl()).toBe("wss://lqz.example/api/ws");
	});

	test("unknown network state counts as online", () => {
		const f = fakes({ connected: null });
		expect(createNativePlatform(f.options).isOnline()).toBe(true);
		f.setNetwork(false);
		expect(createNativePlatform(f.options).isOnline()).toBe(false);
	});

	test("online/offline fire on transitions only", () => {
		const f = fakes();
		const p = createNativePlatform(f.options);
		const seen: string[] = [];
		const off = p.subscribe({
			online: () => seen.push("online"),
			offline: () => seen.push("offline"),
		});
		f.setNetwork(true); // no change
		f.setNetwork(false);
		f.setNetwork(false);
		f.setNetwork(null); // unknown = online again
		f.setNetwork(true);
		expect(seen).toEqual(["offline", "online"]);
		off();
		expect(f.listeners()).toBe(0);
	});

	test("visible fires when the app comes back to the foreground", () => {
		const f = fakes();
		const p = createNativePlatform(f.options);
		expect(p.isVisible()).toBe(true);
		let visible = 0;
		const off = p.subscribe({ visible: () => visible++ });
		f.setApp("active"); // already active
		f.setApp("background");
		expect(p.isVisible()).toBe(false);
		f.setApp("inactive");
		f.setApp("active");
		expect(visible).toBe(1);
		off();
		expect(f.listeners()).toBe(0);
	});

	test("subscribes only to what is asked", () => {
		const f = fakes();
		const off = createNativePlatform(f.options).subscribe({});
		expect(f.listeners()).toBe(0);
		off();
	});

	test("storage, uuid, no cross-tab sync", () => {
		const f = fakes();
		const mem = new Map<string, string>();
		const storage = {
			getItem: (k: string) => mem.get(k) ?? null,
			setItem: (k: string, v: string) => void mem.set(k, v),
			removeItem: (k: string) => void mem.delete(k),
		};
		expect(createNativePlatform(f.options).storage()).toBeNull();
		const p = createNativePlatform({ ...f.options, storage });
		expect(p.storage()).toBe(storage);
		expect(p.uuid()).toBe("uuid-1");
		const off = p.onStorageChange("k", () => {
			throw new Error("never");
		});
		off();
	});
});

describe("with chat-core", () => {
	test("apiFetch calls the absolute URL with the bearer header and no cookies", async () => {
		const f = fakes();
		configurePlatform(createNativePlatform(f.options));
		const calls: { url: string; init: RequestInit }[] = [];
		const realFetch = globalThis.fetch;
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			calls.push({ url, init });
			return new Response(JSON.stringify({ ok: true }), {
				status: 200,
				headers: { "Content-Type": "application/json" },
			});
		}) as unknown as typeof fetch;
		try {
			await apiFetch("/api/me");
		} finally {
			globalThis.fetch = realFetch;
		}
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe("http://localhost:8080/api/me");
		expect(calls[0]?.init.credentials).toBe("omit");
		expect(new Headers(calls[0]?.init.headers).get("Authorization")).toBe(
			"Bearer tok_123",
		);
	});

	test("attachment images load from the API with the bearer header", () => {
		const f = fakes();
		configurePlatform(createNativePlatform(f.options));
		expect(apiUrl("/api/x")).toBe("http://localhost:8080/api/x");
		expect(attachmentSource({ url: "/api/attachments/a1" })).toEqual({
			uri: "http://localhost:8080/api/attachments/a1",
			headers: { Authorization: "Bearer tok_123" },
		});
		expect(getPlatform().credentials).toBe("omit");
	});

	test("avatars: uploaded ones from the API with the bearer header, Google's as is", () => {
		const f = fakes();
		configurePlatform(createNativePlatform(f.options));
		expect(avatarSource("/api/avatars/p1")).toEqual({
			uri: "http://localhost:8080/api/avatars/p1",
			headers: { Authorization: "Bearer tok_123" },
		});
		expect(avatarSource("https://lh3.googleusercontent.com/a/x")).toEqual({
			uri: "https://lh3.googleusercontent.com/a/x",
		});
	});
});

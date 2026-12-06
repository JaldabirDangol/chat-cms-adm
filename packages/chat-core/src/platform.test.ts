import { afterEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { apiFetch } from "./api/client";
import { uploadAttachment } from "./api/endpoints";
import {
	abortError,
	apiUrl,
	appendFile,
	browserPlatform,
	configurePlatform,
	cryptoUuid,
	getPlatform,
	isAbortError,
	isNativeFile,
	resetPlatform,
	socketUrl,
	socketUrlFor,
	uuidFromBytes,
} from "./platform";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
	resetPlatform();
});

type Call = { url: string; init: RequestInit };
function captureFetch(): Call[] {
	const calls: Call[] = [];
	globalThis.fetch = (async (url: string, init: RequestInit) => {
		calls.push({ url, init });
		return Response.json({ ok: true });
	}) as unknown as typeof fetch;
	return calls;
}

const okSchema = z.object({ ok: z.boolean() });

describe("apiFetch through the platform", () => {
	test("browser default: same-origin path, cookie credentials, no auth header", async () => {
		const calls = captureFetch();
		await apiFetch("/api/me", okSchema);
		expect(calls[0]?.url).toBe("/api/me");
		expect(calls[0]?.init.credentials).toBe("same-origin");
		expect(calls[0]?.init.headers).toEqual({ Accept: "application/json" });
	});

	test("app: API address, bearer header, no cookies", async () => {
		configurePlatform({
			apiBase: "http://localhost:8080",
			credentials: "omit",
			authHeaders: () => ({ Authorization: "Bearer t0k" }),
		});
		const calls = captureFetch();
		await apiFetch("/api/chat/note", okSchema, {
			method: "POST",
			body: { note: "hi" },
		});
		expect(calls[0]?.url).toBe("http://localhost:8080/api/chat/note");
		expect(calls[0]?.init.credentials).toBe("omit");
		expect(calls[0]?.init.headers).toEqual({
			Accept: "application/json",
			"Content-Type": "application/json",
			Authorization: "Bearer t0k",
		});
	});

	test("an abort is passed through as an abort, not a network error", async () => {
		globalThis.fetch = (async () => {
			throw abortError();
		}) as unknown as typeof fetch;
		const e = await apiFetch("/api/x", okSchema).catch((e) => e);
		expect(isAbortError(e)).toBe(true);
	});
});

describe("uploads through the platform", () => {
	/** Minimal XMLHttpRequest stand-in (bun has none): records the request, answers 201. */
	class FakeXHR {
		static last: FakeXHR | undefined;
		url = "";
		headers: Record<string, string> = {};
		withCredentials = false;
		body: unknown;
		status = 0;
		statusText = "";
		responseType = "";
		responseText = "";
		upload = { onprogress: null as unknown };
		onload: (() => void) | null = null;
		onerror: (() => void) | null = null;
		onabort: (() => void) | null = null;
		open(_method: string, url: string) {
			this.url = url;
		}
		setRequestHeader(name: string, value: string) {
			this.headers[name] = value;
		}
		send(body: unknown) {
			FakeXHR.last = this;
			this.body = body;
			this.status = 201;
			this.responseText = JSON.stringify({
				attachment: {
					id: "a1",
					kind: "image",
					name: "photo.jpg",
					contentType: "image/jpeg",
					size: 3,
					url: "/api/attachments/a1",
					width: null,
					height: null,
				},
			});
			queueMicrotask(() => this.onload?.());
		}
		abort() {}
	}

	test("app upload: API address, bearer header, no cookies, native file part", async () => {
		const real = (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest;
		(globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest = FakeXHR;
		try {
			configurePlatform({
				apiBase: "http://localhost:8080",
				credentials: "omit",
				authHeaders: () => ({ Authorization: "Bearer t0k" }),
			});
			const parts: unknown[] = [];
			const realAppend = FormData.prototype.append;
			FormData.prototype.append = ((_name: string, value: unknown) => {
				parts.push(value);
			}) as typeof FormData.prototype.append;
			try {
				const a = await uploadAttachment(
					{ uri: "file:///photo.jpg", name: "photo.jpg", type: "image/jpeg" },
					"photo.jpg",
				);
				expect(a.id).toBe("a1");
			} finally {
				FormData.prototype.append = realAppend;
			}
			const xhr = FakeXHR.last;
			expect(xhr?.url).toBe("http://localhost:8080/api/attachments");
			expect(xhr?.withCredentials).toBe(false);
			expect(xhr?.headers.Authorization).toBe("Bearer t0k");
			expect(parts).toEqual([
				{ uri: "file:///photo.jpg", name: "photo.jpg", type: "image/jpeg" },
			]);
		} finally {
			(globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest = real;
		}
	});
});

describe("platform helpers", () => {
	test("configurePlatform keeps unset parts as browser defaults; reset restores", () => {
		configurePlatform({ apiBase: "http://10.0.0.2:8080" });
		expect(getPlatform().apiBase).toBe("http://10.0.0.2:8080");
		expect(getPlatform().credentials).toBe("same-origin");
		expect(apiUrl("/api/ws")).toBe("http://10.0.0.2:8080/api/ws");
		resetPlatform();
		expect(getPlatform()).toBe(browserPlatform);
		expect(apiUrl("/api/ws")).toBe("/api/ws");
	});

	test("socket URLs", () => {
		expect(socketUrl({ protocol: "https:", host: "lqz.example" })).toBe(
			"wss://lqz.example/api/ws",
		);
		expect(socketUrlFor("http://localhost:8080")).toBe(
			"ws://localhost:8080/api/ws",
		);
		expect(socketUrlFor("https://lqz.example")).toBe(
			"wss://lqz.example/api/ws",
		);
	});

	test("uuids are v4", () => {
		const v4 =
			/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
		expect(cryptoUuid()).toMatch(v4);
		expect(uuidFromBytes(new Uint8Array(16).fill(255))).toBe(
			"ffffffff-ffff-4fff-bfff-ffffffffffff",
		);
		expect(uuidFromBytes(new Uint8Array(16))).toMatch(v4);
	});

	test("abort errors are recognised by name", () => {
		expect(isAbortError(abortError())).toBe(true);
		const named = Object.assign(new Error("x"), { name: "AbortError" });
		expect(isAbortError(named)).toBe(true);
		expect(isAbortError(new Error("x"))).toBe(false);
		expect(isAbortError(null)).toBe(false);
	});

	test("file parts: Blob as is, native file as { uri, name, type }", () => {
		const parts: unknown[][] = [];
		const form = {
			append: (...args: unknown[]) => parts.push(args),
		} as unknown as FormData;
		const blob = new Blob(["x"]);
		appendFile(form, "file", blob, "a.txt");
		appendFile(
			form,
			"file",
			{ uri: "content://1", name: "", type: "image/png" },
			"b.png",
		);
		expect(parts[0]).toEqual(["file", blob, "a.txt"]);
		expect(parts[1]).toEqual([
			"file",
			{ uri: "content://1", name: "b.png", type: "image/png" },
		]);
		expect(isNativeFile(blob)).toBe(false);
	});

	test("browser defaults are harmless without a window (server rendering)", () => {
		expect(browserPlatform.isOnline()).toBe(true);
		expect(browserPlatform.isVisible()).toBe(true);
		expect(browserPlatform.storage()).toBeNull();
		const off = browserPlatform.subscribe({ online: () => {} });
		const offSync = browserPlatform.onStorageChange("k", () => {});
		off();
		offSync();
	});
});

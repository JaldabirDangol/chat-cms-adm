import { afterEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { ApiError, apiFetch } from "./client";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

function mockFetch(impl: () => Promise<Response>) {
	globalThis.fetch = impl as unknown as typeof fetch;
}

describe("apiFetch", () => {
	test("parses a valid body", async () => {
		mockFetch(async () => Response.json({ ok: true }));
		expect(await apiFetch("/api/x", z.object({ ok: z.boolean() }))).toEqual({
			ok: true,
		});
	});

	test("maps the error envelope", async () => {
		mockFetch(async () =>
			Response.json(
				{ error: { code: "rate_limited", message: "Slow down" } },
				{ status: 429 },
			),
		);
		const e = await apiFetch("/api/x", z.object({})).catch((e) => e);
		expect(e).toBeInstanceOf(ApiError);
		expect(e.code).toBe("rate_limited");
		expect(e.status).toBe(429);
		expect(e.message).toBe("Slow down");
		expect(e.isUnavailable).toBe(false);
	});

	test("network failure → network error", async () => {
		mockFetch(async () => {
			throw new TypeError("fetch failed");
		});
		const e = await apiFetch("/api/x", z.object({})).catch((e) => e);
		expect(e.code).toBe("network");
		expect(e.isUnavailable).toBe(true);
	});

	test("proxy 502 without JSON → unavailable", async () => {
		mockFetch(async () => new Response("Bad Gateway", { status: 502 }));
		const e = await apiFetch("/api/x", z.object({})).catch((e) => e);
		expect(e.isUnavailable).toBe(true);
	});

	test("unexpected shape → invalid_response", async () => {
		mockFetch(async () => Response.json({ nope: 1 }));
		const e = await apiFetch("/api/x", z.object({ ok: z.boolean() })).catch(
			(e) => e,
		);
		expect(e.code).toBe("invalid_response");
	});

	test("204 without schema resolves", async () => {
		mockFetch(async () => new Response(null, { status: 204 }));
		expect(await apiFetch("/api/x", undefined, { method: "POST" })).toBe(
			undefined,
		);
	});
});

describe("deleteAccount", () => {
	test("POSTs an explicit confirmation to /api/me/delete", async () => {
		let seen: { url: string; init?: RequestInit } | undefined;
		globalThis.fetch = (async (url: string, init?: RequestInit) => {
			seen = { url, init };
			return new Response(null, { status: 204 });
		}) as unknown as typeof fetch;
		const { deleteAccount } = await import("./endpoints");
		await deleteAccount();
		expect(seen?.url).toBe("/api/me/delete");
		expect(seen?.init?.method).toBe("POST");
		expect(JSON.parse(String(seen?.init?.body))).toEqual({ confirm: true });
	});
});

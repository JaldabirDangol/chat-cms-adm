import { describe, expect, test } from "bun:test";
import { cmsJsonResponse } from "./json";
import { createRulesLoader } from "./rules";

const cfg = { url: "http://mino.test", site: "lqz", token: "mino_secret" };
const quiet = () => {};

describe("cmsJsonResponse", () => {
	test("content: 200, JSON, cacheable for 30 s, body is the result", async () => {
		const result = { status: "ok" as const, rules: [], updatedAt: null };
		const res = cmsJsonResponse(result);
		expect(res.status).toBe(200);
		expect(res.headers.get("Content-Type")).toBe(
			"application/json; charset=utf-8",
		);
		expect(res.headers.get("Cache-Control")).toBe("public, max-age=30");
		expect(await res.json()).toEqual(result);
	});

	test("unavailable: 503, not cached", async () => {
		const res = cmsJsonResponse({ status: "unavailable" });
		expect(res.status).toBe(503);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(res.headers.get("Content-Type")).toContain("application/json");
		expect(await res.json()).toEqual({ status: "unavailable" });
	});

	test("with a real loader: last good content survives Mino going down", async () => {
		let up = true;
		const impl = (async () =>
			up
				? new Response(
						JSON.stringify({
							data: [
								{
									id: 1,
									title: "Be kind",
									details: null,
									position: 1,
									updatedAt: "2026-12-01T00:00:00Z",
								},
							],
						}),
					)
				: new Response("down", { status: 502 })) as unknown as typeof fetch;
		const load = createRulesLoader(() => cfg, impl, quiet);
		const first = cmsJsonResponse(await load());
		up = false;
		const second = cmsJsonResponse(await load());
		expect(second.status).toBe(200);
		expect(await second.json()).toEqual(await first.json());
	});

	test("never leaks the Mino token or raw entries", async () => {
		const load = createRulesLoader(() => null, fetch, quiet);
		const res = cmsJsonResponse(await load());
		const text = await res.text();
		expect(res.status).toBe(503);
		expect(text).not.toContain("mino_secret");
		expect(text).toBe('{"status":"unavailable"}');
	});
});

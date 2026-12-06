import { describe, expect, test } from "bun:test";
import { minoConfig } from "./mino";
import {
	createRulesLoader,
	rulesQuery,
	toParagraphs,
	toRulesResult,
} from "./rules";

const cfg = { url: "http://mino.test", site: "lqz", token: "mino_secret" };
const quiet = () => {};

function entry(
	id: number,
	title: string,
	details: string | null,
	updatedAt: string,
) {
	return {
		id,
		title,
		details,
		position: id,
		updatedAt,
		createdAt: updatedAt,
		publishedAt: updatedAt,
	};
}

function jsonFetch(body: unknown, status = 200) {
	const calls: { url: string; init?: RequestInit }[] = [];
	const impl = (async (url: string, init?: RequestInit) => {
		calls.push({ url, init });
		return new Response(JSON.stringify(body), { status });
	}) as unknown as typeof fetch;
	return { impl, calls };
}

describe("minoConfig", () => {
	test("needs url, site and token; trims the trailing slash", () => {
		expect(
			minoConfig({ MINO_URL: "http://x/", MINO_SITE: "lqz", MINO_TOKEN: "t" }),
		).toEqual({
			url: "http://x",
			site: "lqz",
			token: "t",
		});
		expect(minoConfig({ MINO_URL: "http://x", MINO_SITE: "lqz" })).toBeNull();
		expect(minoConfig({})).toBeNull();
	});
});

describe("toParagraphs", () => {
	test("splits on blank lines, keeps single line breaks, drops empties", () => {
		expect(toParagraphs("One\nstill one\r\n\r\nTwo\n \n\n Three ")).toEqual([
			"One\nstill one",
			"Two",
			"Three",
		]);
		expect(toParagraphs(null)).toEqual([]);
		expect(toParagraphs("  ")).toEqual([]);
	});
});

describe("toRulesResult", () => {
	test("keeps CMS order, drops blank titles, finds the latest update", () => {
		const r = toRulesResult([
			entry(2, "B", null, "2026-12-01T00:00:00Z"),
			entry(1, " A ", "x", "2026-12-05T10:00:00Z"),
			entry(3, "  ", "y", "2026-12-09T00:00:00Z"),
		]);
		expect(r).toEqual({
			status: "ok",
			rules: [
				{ id: 2, title: "B", paragraphs: [] },
				{ id: 1, title: "A", paragraphs: ["x"] },
			],
			updatedAt: "2026-12-09T00:00:00Z",
		});
	});

	test("empty list is ok with no date", () => {
		expect(toRulesResult([])).toEqual({
			status: "ok",
			rules: [],
			updatedAt: null,
		});
	});
});

describe("createRulesLoader", () => {
	test("calls Mino with the bearer token and sorted query", async () => {
		const f = jsonFetch({
			data: [entry(1, "A", "x", "2026-12-05T00:00:00Z")],
			meta: {},
		});
		const r = await createRulesLoader(() => cfg, f.impl, quiet)();
		expect(r.status).toBe("ok");
		expect(f.calls[0]?.url).toBe(`http://mino.test/api/lqz/${rulesQuery}`);
		expect(new Headers(f.calls[0]?.init?.headers).get("authorization")).toBe(
			"Bearer mino_secret",
		);
	});

	test("not configured → unavailable, no request", async () => {
		const f = jsonFetch({ data: [] });
		expect(await createRulesLoader(() => null, f.impl, quiet)()).toEqual({
			status: "unavailable",
		});
		expect(f.calls).toHaveLength(0);
	});

	test("HTTP error or bad shape → unavailable", async () => {
		const err = jsonFetch({ data: null, error: { status: 401 } }, 401);
		expect(await createRulesLoader(() => cfg, err.impl, quiet)()).toEqual({
			status: "unavailable",
		});
		const bad = jsonFetch({ data: [{ id: "1", title: 5 }] });
		expect(await createRulesLoader(() => cfg, bad.impl, quiet)()).toEqual({
			status: "unavailable",
		});
	});

	test("Mino down after a good load → serves the last good rules", async () => {
		let down = false;
		const impl = (async () => {
			if (down) throw new Error("ECONNREFUSED");
			return new Response(
				JSON.stringify({ data: [entry(1, "A", null, "2026-12-05T00:00:00Z")] }),
			);
		}) as unknown as typeof fetch;
		const load = createRulesLoader(() => cfg, impl, quiet);
		const first = await load();
		down = true;
		expect(await load()).toEqual(first);
	});
});

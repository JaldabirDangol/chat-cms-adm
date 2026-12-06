import { afterEach, describe, expect, test } from "bun:test";
import {
	ContentUnavailableError,
	fetchContent,
	parseContent,
	ruleParagraphs,
} from "./cms";

const site = {
	name: "Site",
	shortName: "S",
	tagline: "t",
	description: "extra fields are ignored",
	rules: {
		heading: "Rules",
		lead: "l",
		listLabel: "ll",
		empty: "e",
		rulesTab: "Rules",
		gamesTab: "Games",
		gamesLabel: "gl",
		gamesEmpty: "ge",
		closingCta: "ignored",
	},
	gallery: { heading: "Gallery", lead: "l", empty: "e" },
	chat: {
		signIn: { heading: "h", text: "t" },
		emptyThread: "e",
		offline: { heading: "h", text: "t" },
		notes: [],
	},
};

describe("parseContent", () => {
	test("200 with a valid body", () => {
		const out = parseContent("site", 200, { status: "ok", site });
		expect(out.site.rules.gamesTab).toBe("Games");
		expect("description" in out.site).toBe(false);
		expect(
			parseContent("rules", 200, {
				status: "ok",
				rules: [{ id: 1, title: "A", paragraphs: ["x"] }],
				updatedAt: null,
			}).rules,
		).toHaveLength(1);
		expect(
			parseContent("games", 200, {
				status: "ok",
				games: [
					{
						id: 1,
						name: "G",
						summary: null,
						image: { url: "https://x/y.webp", width: 8, height: 8, alt: "" },
					},
				],
			}).games[0]?.name,
		).toBe("G");
	});

	test("503 is unavailable; other errors and bad bodies are invalid", () => {
		const reason = (fn: () => unknown) => {
			try {
				fn();
			} catch (e) {
				return e instanceof ContentUnavailableError ? e.reason : "other";
			}
			return "none";
		};
		expect(
			reason(() => parseContent("site", 503, { status: "unavailable" })),
		).toBe("unavailable");
		expect(reason(() => parseContent("site", 500, null))).toBe("invalid");
		expect(reason(() => parseContent("site", 200, { status: "ok" }))).toBe(
			"invalid",
		);
		expect(
			reason(() => parseContent("rules", 200, { status: "ok", rules: "x" })),
		).toBe("invalid");
	});
});

describe("fetchContent", () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	test("GETs <site>/content/<kind>.json without cookies", async () => {
		const calls: { url: string; init: RequestInit | undefined }[] = [];
		globalThis.fetch = (async (url: string, init?: RequestInit) => {
			calls.push({ url, init });
			return new Response(JSON.stringify({ status: "ok", site }), {
				status: 200,
			});
		}) as typeof fetch;
		const out = await fetchContent("http://localhost:3000/", "site", {
			headers: { "X-Client": "c" },
		});
		expect(out.site.name).toBe("Site");
		expect(calls[0]?.url).toBe("http://localhost:3000/content/site.json");
		expect(calls[0]?.init?.credentials).toBe("omit");
		expect(calls[0]?.init?.headers).toEqual({
			Accept: "application/json",
			"X-Client": "c",
		});
	});

	test("network failure → ContentUnavailableError(network)", async () => {
		globalThis.fetch = (async () => {
			throw new TypeError("Network request failed");
		}) as unknown as typeof fetch;
		const err = await fetchContent("http://x", "games").catch((e) => e);
		expect(err).toBeInstanceOf(ContentUnavailableError);
		expect(err.reason).toBe("network");
	});
});

test("ruleParagraphs drops blank paragraphs and keeps line breaks", () => {
	expect(
		ruleParagraphs({ id: 1, title: "T", paragraphs: ["a\nb", "  ", " c "] }),
	).toEqual(["a\nb", "c"]);
});

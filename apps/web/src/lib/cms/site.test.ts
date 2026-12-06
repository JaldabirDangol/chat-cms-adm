import { describe, expect, test } from "bun:test";
import seed from "../../../../../scripts/cms/seed.json";
import { createSiteLoader, fetchSiteContent, safeHref, schemas } from "./site";

const cfg = { url: "http://mino.test", site: "lqz", token: "mino_secret" };
const quiet = () => {};

/** A fake Mino serving seed.json plus the given collections (keyed by plural). */
function fakeMino(extra: Record<string, unknown[]> = {}) {
	const calls: string[] = [];
	const impl = (async (input: string) => {
		const url = new URL(input);
		calls.push(url.pathname + url.search);
		const name = url.pathname.split("/").pop() ?? "";
		const singles = seed.singles as Record<string, unknown>;
		const lists = { ...seed.collections, ...extra } as Record<
			string,
			unknown[]
		>;
		const stamp = { id: 1, createdAt: "x", updatedAt: "x", publishedAt: "x" };
		if (name in singles) {
			return Response.json({
				data: { ...stamp, ...(singles[name] as object) },
			});
		}
		return Response.json({
			data: (lists[name] ?? []).map((e, i) => ({
				...stamp,
				id: i + 1,
				...(e as object),
			})),
			meta: {},
		});
	}) as unknown as typeof fetch;
	return { impl, calls };
}

describe("seed.json", () => {
	test("matches the website's schemas", () => {
		const s = seed.singles;
		expect(schemas.siteInfo.safeParse(s["site-info"]).success).toBe(true);
		expect(schemas.homePage.safeParse({ ...s["home-page"] }).success).toBe(
			true,
		);
		expect(schemas.aboutPage.safeParse(s["about-page"]).success).toBe(true);
		expect(schemas.rulesPage.safeParse(s["rules-page"]).success).toBe(true);
		expect(schemas.galleryPage.safeParse(s["gallery-page"]).success).toBe(true);
		expect(schemas.chatPage.safeParse(s["chat-page"]).success).toBe(true);
	});
});

describe("fetchSiteContent", () => {
	test("maps Mino content into the page shape", async () => {
		const mino = fakeMino({
			updates: [
				{
					title: "News",
					summary: "Hi",
					date: "2026-12-01",
					link: "javascript:alert(1)",
				},
			],
			"contact-channels": [
				{ label: "Email", value: "a@b.c", href: "mailto:a@b.c", position: 1 },
				{ label: "Bad", value: "x", href: "javascript:alert(1)", position: 2 },
			],
		});
		const site = await fetchSiteContent(cfg, mino.impl);
		expect(site.name).toBe(seed.singles["site-info"].name);
		expect(site.home.hero.heading).toEqual([
			"Top up your game,",
			"one chat away.",
		]);
		expect(site.home.intro.body).toHaveLength(2);
		expect(site.home.steps.items.map((s) => s.title)).toEqual(
			seed.collections.steps.map((s) => s.title),
		);
		expect(site.about.values).toHaveLength(3);
		expect(site.chat.notes).toHaveLength(3);
		expect(site.home.updates.items).toEqual([
			{ id: 1, title: "News", summary: "Hi", date: "2026-12-01", link: null },
		]);
		expect(site.chat.channels).toEqual([
			{ label: "Email", value: "a@b.c", href: "mailto:a@b.c" },
		]);
		expect(mino.calls).toContain(
			"/api/lqz/updates?sort=date:desc&pagination[pageSize]=6",
		);
	});
});

describe("safeHref", () => {
	test("allows only listed protocols and no credentials", () => {
		expect(safeHref("https://x.com/a", ["https:"])).toBe("https://x.com/a");
		expect(safeHref("http://x.com", ["https:"])).toBeNull();
		expect(safeHref("https://u:p@x.com", ["https:"])).toBeNull();
		expect(safeHref("not a url", ["https:"])).toBeNull();
		expect(safeHref("tel:+123", ["tel:"])).toBe("tel:+123");
	});
});

describe("createSiteLoader", () => {
	test("not configured → unavailable", async () => {
		expect(await createSiteLoader(() => null, { log: quiet })()).toEqual({
			status: "unavailable",
		});
	});

	test("one missing page fails the load (never half a site)", async () => {
		const mino = fakeMino();
		const impl = (async (input: string) =>
			input.includes("/about-page")
				? new Response("{}", { status: 404 })
				: mino.impl(input)) as unknown as typeof fetch;
		const r = await createSiteLoader(() => cfg, {
			fetchImpl: impl,
			log: quiet,
		})();
		expect(r.status).toBe("unavailable");
	});

	test("caches for the TTL, refetches after, serves last good when Mino fails", async () => {
		let t = 0;
		let down = false;
		const mino = fakeMino();
		const impl = (async (input: string) => {
			if (down) throw new Error("ECONNREFUSED");
			return mino.impl(input);
		}) as unknown as typeof fetch;
		const load = createSiteLoader(() => cfg, {
			fetchImpl: impl,
			ttlMs: 1000,
			now: () => t,
			log: quiet,
		});
		const first = await load();
		expect(first.status).toBe("ok");
		const n = mino.calls.length;
		t = 500;
		await load();
		expect(mino.calls.length).toBe(n); // cached
		t = 2000;
		down = true;
		expect(await load()).toEqual(first); // last good
	});

	test("concurrent callers share one fetch", async () => {
		const mino = fakeMino();
		const load = createSiteLoader(() => cfg, {
			fetchImpl: mino.impl,
			log: quiet,
		});
		await Promise.all([load(), load(), load()]);
		expect(mino.calls.length).toBe(11);
	});
});

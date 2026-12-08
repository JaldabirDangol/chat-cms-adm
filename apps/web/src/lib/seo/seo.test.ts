import { describe, expect, test } from "bun:test";
import {
	normalizeOrigin,
	pageSeo,
	robotsTxt,
	siteJsonLd,
	sitemapXml,
} from "./seo";

const O = "https://lqz.example";

describe("seo", () => {
	test("origins", () => {
		expect(normalizeOrigin("https://lqz.example/")).toBe(O);
		expect(normalizeOrigin(" http://127.0.0.1:3000 ")).toBe(
			"http://127.0.0.1:3000",
		);
		expect(normalizeOrigin("https://lqz.example/x")).toBeNull();
		expect(normalizeOrigin("https://a:b@lqz.example")).toBeNull();
		expect(normalizeOrigin("ftp://lqz.example")).toBeNull();
		expect(normalizeOrigin("lqz.example")).toBeNull();
		expect(normalizeOrigin("")).toBeNull();
		expect(normalizeOrigin(undefined)).toBeNull();
	});

	test("page tags", () => {
		const { meta, links } = pageSeo({
			title: "About — LQZ",
			description: " Who we are ",
			path: "/about",
			siteName: "LQZ",
			origin: O,
		});
		const get = (k: string) =>
			meta.find((m) => m.property === k || m.name === k)?.content;
		expect(meta[0]).toEqual({ title: "About — LQZ" });
		expect(get("description")).toBe("Who we are");
		expect(get("og:url")).toBe(`${O}/about`);
		expect(get("og:image")).toBe(`${O}/brand/share-1200x630.png`);
		expect(get("og:site_name")).toBe("LQZ");
		expect(get("twitter:card")).toBe("summary_large_image");
		expect(get("robots")).toBeUndefined();
		expect(links).toEqual([{ rel: "canonical", href: `${O}/about` }]);
	});

	test("without an address: no absolute links", () => {
		const { meta, links } = pageSeo({ title: "T", path: "/" });
		expect(meta.some((m) => m.property === "og:url")).toBe(false);
		expect(links).toEqual([]);
	});

	test("noindex pages carry no share tags", () => {
		const { meta, links } = pageSeo({
			title: "Chat",
			path: "/chat",
			origin: O,
			noindex: true,
		});
		expect(meta).toEqual([
			{ title: "Chat" },
			{ name: "robots", content: "noindex, nofollow" },
		]);
		expect(links).toEqual([]);
	});

	test("robots.txt", () => {
		const txt = robotsTxt(O);
		expect(txt).toContain("Disallow: /chat\n");
		expect(txt).toContain("Disallow: /api/\n");
		expect(txt).toContain(`Sitemap: ${O}/sitemap.xml`);
	});

	test("sitemap", () => {
		const xml = sitemapXml(O);
		expect(xml).toStartWith('<?xml version="1.0" encoding="UTF-8"?>');
		expect(xml).toContain(`<loc>${O}/</loc>`);
		expect(xml).toContain(`<loc>${O}/rules</loc>`);
		expect(xml).not.toContain("/chat");
		expect(sitemapXml("https://a.example", ["/x&y"])).toContain("/x&amp;y");
	});

	test("JSON-LD can't close its script tag", () => {
		const ld = siteJsonLd(O, "</script><b>", "d");
		expect(ld).not.toContain("</script>");
		expect(JSON.parse(ld)["@graph"][0].name).toBe("</script><b>");
	});
});

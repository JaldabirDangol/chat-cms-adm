/**
 * Search and sharing (docs/phases/08-production.md "SEO"): page tags, robots.txt and
 * sitemap.xml. Pure: the site's address comes in as `origin` (siteOrigin in origin.ts), all
 * words from Mino. Nothing here invents facts about the business.
 */

/** Public pages, in the sitemap and indexable. The chat and the gallery need a sign-in. */
export const PUBLIC_PATHS = ["/", "/about", "/rules"] as const;

/** Never indexed: the signed-in chat, its gallery, the API and the apps' content feeds. */
export const PRIVATE_PREFIXES = ["/chat", "/api/", "/content/"] as const;

/** Shared when a page is posted on social apps: the crown badge on the site's plum. */
export const SHARE_IMAGE = {
	path: "/brand/share-1200x630.png",
	width: 1200,
	height: 630,
	type: "image/png",
} as const;

/**
 * "https://example.com/" or "http://127.0.0.1:3000" → "https://example.com" / as is; null for
 * anything that isn't a plain http(s) origin (path, query, user info).
 */
export function normalizeOrigin(
	value: string | undefined | null,
): string | null {
	const v = value?.trim();
	if (!v) return null;
	let url: URL;
	try {
		url = new URL(v);
	} catch {
		return null;
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") return null;
	if (url.username || url.password || url.search || url.hash) return null;
	if (url.pathname !== "/" && url.pathname !== "") return null;
	return url.origin;
}

/** Absolute address of a path on the site. */
export const absoluteUrl = (origin: string, path: string) =>
	`${origin}${path.startsWith("/") ? path : `/${path}`}`;

type Meta = Record<string, string>;
type Link = Record<string, string>;

export type PageSeo = {
	/** Full title, e.g. "About — Site name". */
	title: string;
	description?: string | null;
	/** Path of this page without query, e.g. "/about". */
	path: string;
	siteName?: string | null;
	/** Null until the root loader has run (or when the address is unknown). */
	origin?: string | null;
	/** Signed-in or error pages: keep them out of search. */
	noindex?: boolean;
};

/** Title, description, canonical, Open Graph and Twitter card tags for one page. */
export function pageSeo(p: PageSeo): { meta: Meta[]; links: Link[] } {
	const meta: Meta[] = [{ title: p.title }];
	const description = p.description?.trim();
	if (description) meta.push({ name: "description", content: description });
	if (p.noindex) {
		meta.push({ name: "robots", content: "noindex, nofollow" });
		return { meta, links: [] };
	}
	meta.push(
		{ property: "og:type", content: "website" },
		{ property: "og:title", content: p.title },
		{ name: "twitter:card", content: "summary_large_image" },
		{ name: "twitter:title", content: p.title },
	);
	if (p.siteName) meta.push({ property: "og:site_name", content: p.siteName });
	if (description) {
		meta.push(
			{ property: "og:description", content: description },
			{ name: "twitter:description", content: description },
		);
	}
	const links: Link[] = [];
	if (p.origin) {
		const url = absoluteUrl(p.origin, p.path);
		const image = absoluteUrl(p.origin, SHARE_IMAGE.path);
		meta.push(
			{ property: "og:url", content: url },
			{ property: "og:image", content: image },
			{ property: "og:image:width", content: String(SHARE_IMAGE.width) },
			{ property: "og:image:height", content: String(SHARE_IMAGE.height) },
			{ property: "og:image:type", content: SHARE_IMAGE.type },
			{ name: "twitter:image", content: image },
		);
		if (p.siteName)
			meta.push({ property: "og:image:alt", content: p.siteName });
		links.push({ rel: "canonical", href: url });
	}
	return { meta, links };
}

/** JSON-LD for the home page: the site and who runs it, from Mino's name and description. */
export function siteJsonLd(
	origin: string,
	name: string,
	description: string,
): string {
	const data = {
		"@context": "https://schema.org",
		"@graph": [
			{
				"@type": "WebSite",
				"@id": `${origin}/#website`,
				url: `${origin}/`,
				name,
				description,
			},
			{
				"@type": "Organization",
				"@id": `${origin}/#organization`,
				url: `${origin}/`,
				name,
				logo: absoluteUrl(origin, "/brand/badge-720.webp"),
			},
		],
	};
	// "<" can't end the script element early.
	return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** robots.txt: everything public is open, the private parts are not, and where the sitemap is. */
export function robotsTxt(origin: string): string {
	return [
		"User-agent: *",
		...PRIVATE_PREFIXES.map((p) => `Disallow: ${p}`),
		"Allow: /",
		"",
		`Sitemap: ${absoluteUrl(origin, "/sitemap.xml")}`,
		"",
	].join("\n");
}

const xmlEscape = (s: string) =>
	s.replace(/[<>&'"]/g, (c) =>
		c === "<"
			? "&lt;"
			: c === ">"
				? "&gt;"
				: c === "&"
					? "&amp;"
					: c === "'"
						? "&apos;"
						: "&quot;",
	);

/** sitemap.xml of the public pages. No <lastmod>: we don't know when Mino's copy changed. */
export function sitemapXml(
	origin: string,
	paths: readonly string[] = PUBLIC_PATHS,
): string {
	const urls = paths
		.map((p) => `  <url><loc>${xmlEscape(absoluteUrl(origin, p))}</loc></url>`)
		.join("\n");
	return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

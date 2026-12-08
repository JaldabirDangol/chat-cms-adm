/**
 * The website's public address for canonical links, share cards, robots.txt and the
 * sitemap. Server only: SITE_URL (e.g. https://example.com) when set, which production must
 * set (behind a proxy the request's own address can be an internal one); otherwise the
 * address of the request itself (dev).
 */
import { normalizeOrigin } from "./seo";

export function siteOrigin(request?: Request): string | null {
	return (
		normalizeOrigin(process.env.SITE_URL) ??
		(request ? normalizeOrigin(new URL(request.url).origin) : null)
	);
}

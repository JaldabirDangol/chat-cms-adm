import { getRouteApi } from "@tanstack/react-router";
import type { AppDownloads } from "../apps/format";
import { pageSeo } from "../seo/seo";
import type { SiteContent, SiteResult } from "./site";

const root = getRouteApi("__root__");

/**
 * The site's content from Mino, loaded once by the root route. The root only renders
 * pages when it loaded, so components can rely on it.
 */
export function useSite(): SiteContent {
	const result = root.useLoaderData() as SiteResult;
	if (result.status !== "ok") throw new Error("Site content is not loaded");
	return result.site;
}

/** Android app download links (src/lib/apps/downloads.ts); none until set on the server. */
export function useAppDownloads(): AppDownloads {
	const data = root.useLoaderData() as { apps?: AppDownloads };
	return data.apps ?? { customer: null };
}

/** The site's public address (SITE_URL), or null when it isn't set. */
export function useSiteOrigin(): string | null {
	const data = root.useLoaderData() as { origin?: string | null };
	return data.origin ?? null;
}

/** For route `head` functions: the site content from the root match, if loaded. */
export function siteFromMatches(
	matches: readonly { routeId: string; loaderData?: unknown }[],
): SiteContent | null {
	const data = matches.find((m) => m.routeId === "__root__")?.loaderData as
		| SiteResult
		| undefined;
	return data?.status === "ok" ? data.site : null;
}

/** The site's public address from the root loader, or null (unknown, or not loaded yet). */
export function originFromMatches(
	matches: readonly { routeId: string; loaderData?: unknown }[],
): string | null {
	const data = matches.find((m) => m.routeId === "__root__")?.loaderData as
		| { origin?: string | null }
		| undefined;
	return data?.origin ?? null;
}

/** "Page — Site name", or just the page name if content is not loaded. */
export function pageTitle(
	page: string,
	matches: readonly { routeId: string; loaderData?: unknown }[],
): string {
	const site = siteFromMatches(matches);
	return site ? `${page} — ${site.name}` : page;
}

type Matches = readonly { routeId: string; loaderData?: unknown }[];

/**
 * Head tags of a public page (src/lib/seo/seo.ts): "Page — Site name" (the site's name alone
 * on the home page), its description, canonical link and share card.
 */
export function publicPageHead(
	matches: Matches,
	page: { name: string | null; path: string; description?: string | null },
) {
	const site = siteFromMatches(matches);
	return pageSeo({
		title: page.name ? pageTitle(page.name, matches) : (site?.name ?? ""),
		description: page.description ?? site?.description,
		path: page.path,
		siteName: site?.name,
		origin: originFromMatches(matches),
	});
}

/** Head tags of a page search engines should skip (chat, gallery, errors). */
export function privatePageHead(title: string) {
	return pageSeo({ title, path: "/", noindex: true });
}

import { getRouteApi } from "@tanstack/react-router";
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

/** For route `head` functions: the site content from the root match, if loaded. */
export function siteFromMatches(
	matches: readonly { routeId: string; loaderData?: unknown }[],
): SiteContent | null {
	const data = matches.find((m) => m.routeId === "__root__")?.loaderData as
		| SiteResult
		| undefined;
	return data?.status === "ok" ? data.site : null;
}

/** "Page — Site name", or just the page name if content is not loaded. */
export function pageTitle(
	page: string,
	matches: readonly { routeId: string; loaderData?: unknown }[],
): string {
	const site = siteFromMatches(matches);
	return site ? `${page} — ${site.name}` : page;
}

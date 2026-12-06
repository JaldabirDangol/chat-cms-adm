/**
 * The website's CMS content (src/lib/cms.ts) through React Query: cached, retried once,
 * refreshed on pull-to-refresh. Screens show their own loading / unavailable states and
 * never invent text.
 */
import { useQuery } from "@tanstack/react-query";
import { CLIENT_HEADER, SITE_URL } from "../config";
import { type ContentKind, fetchContent } from "../lib/cms";

export const contentKeys = {
	all: ["content"] as const,
	of: (kind: ContentKind) => ["content", kind] as const,
};

function useContent<K extends ContentKind>(kind: K) {
	return useQuery({
		queryKey: contentKeys.of(kind),
		queryFn: ({ signal }) =>
			fetchContent(SITE_URL, kind, {
				signal,
				headers: { "X-Client": CLIENT_HEADER },
			}),
		staleTime: 5 * 60_000,
		gcTime: 24 * 60 * 60_000,
		retry: 1,
	});
}

/** Site-wide copy (names, page headings, chat texts). `data` is undefined until loaded. */
export function useSite() {
	const q = useContent("site");
	return { ...q, site: q.data?.site };
}

export function useRules() {
	return useContent("rules");
}

export function useGames() {
	return useContent("games");
}

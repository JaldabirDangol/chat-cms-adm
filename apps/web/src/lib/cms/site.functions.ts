import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { siteOrigin } from "../seo/origin";
import { loadDownloads, loadSite } from "./loaders";

/**
 * Server function: runs only on the server, so the Mino token stays there. Also returns the
 * site's public address for canonical links and share cards (src/lib/seo/origin.ts) and the
 * Android app downloads uploaded in Mino (src/lib/apps/downloads.ts).
 */
export const getSiteContent = createServerFn({ method: "GET" }).handler(
	async () => {
		const [site, apps] = await Promise.all([loadSite(), loadDownloads()]);
		return { ...site, origin: siteOrigin(getRequest()), apps };
	},
);

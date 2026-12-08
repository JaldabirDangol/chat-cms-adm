import { createFileRoute } from "@tanstack/react-router";

/** sitemap.xml of the public pages (src/lib/seo/seo.ts). */
export const Route = createFileRoute("/sitemap.xml")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const { siteOrigin } = await import("#/lib/seo/origin");
				const { PUBLIC_PATHS, sitemapXml } = await import("#/lib/seo/seo");
				const { loadDownloads } = await import("#/lib/cms/loaders");
				const origin = siteOrigin(request);
				if (!origin) return new Response("Not found", { status: 404 });
				// The app page only once there is something to download.
				const paths = (await loadDownloads()).customer
					? [...PUBLIC_PATHS, "/download"]
					: PUBLIC_PATHS;
				return new Response(sitemapXml(origin, paths), {
					headers: {
						"Content-Type": "application/xml; charset=utf-8",
						"Cache-Control": "public, max-age=3600",
					},
				});
			},
		},
	},
});

import { createFileRoute } from "@tanstack/react-router";

/** robots.txt (src/lib/seo/seo.ts). */
export const Route = createFileRoute("/robots.txt")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const { siteOrigin } = await import("#/lib/seo/origin");
				const { robotsTxt } = await import("#/lib/seo/seo");
				const origin = siteOrigin(request);
				return new Response(
					origin ? robotsTxt(origin) : "User-agent: *\nAllow: /\n",
					{
						headers: {
							"Content-Type": "text/plain; charset=utf-8",
							"Cache-Control": "public, max-age=3600",
						},
					},
				);
			},
		},
	},
});

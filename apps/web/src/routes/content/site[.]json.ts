import { createFileRoute } from "@tanstack/react-router";
import { cmsJsonResponse } from "#/lib/cms/json";

/** Public, cacheable site content for the apps (docs/api/cms-v1.md). */
export const Route = createFileRoute("/content/site.json")({
	server: {
		handlers: {
			GET: async () => {
				const { loadSite } = await import("#/lib/cms/loaders");
				return cmsJsonResponse(await loadSite());
			},
		},
	},
});

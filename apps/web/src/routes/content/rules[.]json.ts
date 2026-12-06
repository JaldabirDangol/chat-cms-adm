import { createFileRoute } from "@tanstack/react-router";
import { cmsJsonResponse } from "#/lib/cms/json";

/** Public, cacheable rules content for the apps (docs/api/cms-v1.md). */
export const Route = createFileRoute("/content/rules.json")({
	server: {
		handlers: {
			GET: async () => {
				const { loadRules } = await import("#/lib/cms/loaders");
				return cmsJsonResponse(await loadRules());
			},
		},
	},
});

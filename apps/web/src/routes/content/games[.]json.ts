import { createFileRoute } from "@tanstack/react-router";
import { cmsJsonResponse } from "#/lib/cms/json";

/** Public, cacheable games content for the apps (docs/api/cms-v1.md). */
export const Route = createFileRoute("/content/games.json")({
	server: {
		handlers: {
			GET: async () => {
				const { loadGames } = await import("#/lib/cms/loaders");
				return cmsJsonResponse(await loadGames());
			},
		},
	},
});

import { createServerFn } from "@tanstack/react-start";
import { loadGames, loadRules } from "./loaders";

/**
 * Rules and games for the Rules & Games page, fetched in parallel. Server function:
 * runs only on the server, so the Mino token stays there.
 */
export const getRulesAndGames = createServerFn({ method: "GET" }).handler(
	async () => {
		const [rules, games] = await Promise.all([loadRules(), loadGames()]);
		return { rules, games };
	},
);

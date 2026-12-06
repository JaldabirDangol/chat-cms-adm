import { createServerFn } from "@tanstack/react-start";
import { createGamesLoader } from "./games";
import { minoConfig } from "./mino";
import { createRulesLoader } from "./rules";

const loadRules = createRulesLoader(() => minoConfig());
const loadGames = createGamesLoader(() => minoConfig());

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

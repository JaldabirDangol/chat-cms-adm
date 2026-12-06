/**
 * Games for the Rules & Games page, from Mino (collection `game`, docs/api/cms-v1.md).
 * The server function in rules.functions.ts wraps `createGamesLoader`.
 */
import { z } from "zod";
import { type MinoConfig, minoGet } from "./mino";
import { safeHref } from "./site";

export type Game = {
	id: number;
	name: string;
	summary: string | null;
	image: {
		url: string;
		width: number | null;
		height: number | null;
		alt: string;
	};
};

export type GamesResult =
	| { status: "ok"; games: Game[] }
	| { status: "unavailable" };

export const gameEntrySchema = z.object({
	id: z.number(),
	name: z.string(),
	summary: z.string().nullable(),
	image: z
		.object({
			url: z.string(),
			width: z.number().nullable().optional(),
			height: z.number().nullable().optional(),
			alternativeText: z.string().nullable().optional(),
			mime: z.string(),
		})
		.nullable(),
});

export const gamesQuery =
	"games?sort=position:asc&populate=image&fields=name,summary,position&pagination[pageSize]=100";

/** Keeps games with a name and a usable picture (an http(s) image). */
export function toGames(entries: z.infer<typeof gameEntrySchema>[]): Game[] {
	return entries.flatMap((e) => {
		const name = e.name.trim();
		const url = e.image?.mime.startsWith("image/")
			? safeHref(e.image.url, ["https:", "http:"])
			: null;
		if (!name || !e.image || !url) return [];
		return [
			{
				id: e.id,
				name,
				summary: e.summary?.trim() || null,
				image: {
					url,
					width: e.image.width ?? null,
					height: e.image.height ?? null,
					alt: e.image.alternativeText?.trim() ?? "",
				},
			},
		];
	});
}

/** Last good list when Mino fails, otherwise "unavailable" (never invents games). */
export function createGamesLoader(
	getConfig: () => MinoConfig | null,
	fetchImpl: typeof fetch = fetch,
	log: (msg: string) => void = (m) => console.warn(m),
) {
	let lastGood: GamesResult | null = null;
	return async function loadGames(): Promise<GamesResult> {
		try {
			const cfg = getConfig();
			if (!cfg) throw new Error("MINO_URL, MINO_SITE or MINO_TOKEN not set");
			const entries = await minoGet(
				cfg,
				gamesQuery,
				z.array(gameEntrySchema),
				fetchImpl,
			);
			lastGood = { status: "ok", games: toGames(entries) };
			return lastGood;
		} catch (err) {
			log(`[cms] games: ${(err as Error).message}`);
			return lastGood ?? { status: "unavailable" };
		}
	};
}

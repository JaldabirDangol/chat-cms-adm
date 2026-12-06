/**
 * Game names from Mino for the Live page's Game field (docs/api/live-wins-v1.md).
 * SERVER ONLY: the read-only Mino token (MINO_URL, MINO_SITE, MINO_TOKEN in
 * apps/admin/.env, never VITE_-prefixed) stays in this server function.
 * The names are public anyway (website Rules & Games page).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const responseSchema = z.object({
	data: z.array(z.object({ name: z.string().nullable() })),
});

const TTL_MS = 5 * 60_000;
let cache: { names: string[]; at: number } | null = null;

export const getGameNames = createServerFn({ method: "GET" }).handler(
	async (): Promise<string[]> => {
		if (cache && Date.now() - cache.at < TTL_MS) return cache.names;
		const url = process.env.MINO_URL?.trim().replace(/\/+$/, "");
		const site = process.env.MINO_SITE?.trim();
		const token = process.env.MINO_TOKEN?.trim();
		if (!url || !site || !token) return cache?.names ?? [];
		try {
			const res = await fetch(
				`${url}/api/${site}/games?sort=position:asc&fields=name&pagination[pageSize]=100`,
				{
					headers: {
						Authorization: `Bearer ${token}`,
						Accept: "application/json",
					},
					signal: AbortSignal.timeout(5000),
				},
			);
			if (!res.ok) throw new Error(`Mino returned ${res.status}`);
			const { data } = responseSchema.parse(await res.json());
			const names = data.flatMap((g) =>
				g.name?.trim() ? [g.name.trim()] : [],
			);
			cache = { names, at: Date.now() };
			return names;
		} catch (err) {
			// Last good list (or none): suggestions are a convenience, never invented.
			console.warn(`game names: ${(err as Error).message}`);
			return cache?.names ?? [];
		}
	},
);

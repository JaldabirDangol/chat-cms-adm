/**
 * Game names for the live wins suggestions, from the website's public CMS JSON
 * (docs/api/cms-v1.md `/content/games.json`), so the phone never holds the Mino token.
 * Only a convenience: anything wrong means no suggestions, never invented names.
 */
import { z } from "zod";

const schema = z.object({
	status: z.literal("ok"),
	games: z.array(z.object({ name: z.string() })),
});

export function parseGameNames(json: unknown): string[] {
	const parsed = schema.safeParse(json);
	if (!parsed.success) return [];
	return parsed.data.games.map((g) => g.name.trim()).filter(Boolean);
}

export async function fetchGameNames(
	siteUrl: string,
	signal?: AbortSignal,
): Promise<string[]> {
	const res = await fetch(`${siteUrl.replace(/\/+$/, "")}/content/games.json`, {
		credentials: "omit",
		headers: { Accept: "application/json" },
		signal,
	});
	if (!res.ok) throw new Error(`games.json: ${res.status}`);
	return parseGameNames(await res.json());
}

/** Suggestions to show for what is typed: contains it, isn't already it, at most `max`. */
export function matchSuggestions(
	names: readonly string[],
	typed: string,
	max = 6,
): string[] {
	const q = typed.trim().toLowerCase();
	return names
		.filter((n) => n.toLowerCase().includes(q) && n.toLowerCase() !== q)
		.slice(0, max);
}

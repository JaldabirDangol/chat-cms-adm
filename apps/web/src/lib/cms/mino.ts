/**
 * Mino (CMS) client — SERVER ONLY.
 *
 * Reads published content from Mino's REST API with a read-only token kept on the
 * server (MINO_URL, MINO_SITE, MINO_TOKEN). Import it only from server function
 * handlers so the token never reaches the browser bundle.
 * Contract: docs/api/cms-v1.md.
 */
import { z } from "zod";

export type MinoConfig = { url: string; site: string; token: string };

export function minoConfig(
	env: Record<string, string | undefined> = process.env,
): MinoConfig | null {
	const url = env.MINO_URL?.trim().replace(/\/+$/, "");
	const site = env.MINO_SITE?.trim();
	const token = env.MINO_TOKEN?.trim();
	if (!url || !site || !token) return null;
	return { url, site, token };
}

export class MinoError extends Error {}

/** GET /api/{site}/{path} and validate the `data` envelope with `schema`. */
export async function minoGet<T>(
	cfg: MinoConfig,
	path: string,
	schema: z.ZodType<T>,
	fetchImpl: typeof fetch = fetch,
): Promise<T> {
	let res: Response;
	try {
		res = await fetchImpl(`${cfg.url}/api/${cfg.site}/${path}`, {
			headers: {
				Authorization: `Bearer ${cfg.token}`,
				Accept: "application/json",
			},
			signal: AbortSignal.timeout(5000),
		});
	} catch (err) {
		throw new MinoError(`Mino unreachable: ${(err as Error).message}`);
	}
	if (!res.ok) throw new MinoError(`Mino returned ${res.status} for ${path}`);
	const parsed = z.object({ data: schema }).safeParse(await res.json());
	if (!parsed.success) {
		throw new MinoError(`Unexpected Mino response for ${path}`);
	}
	return parsed.data.data;
}

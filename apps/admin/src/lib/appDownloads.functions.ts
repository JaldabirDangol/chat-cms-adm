/**
 * The Android apps for Settings (appDownloads.ts). SERVER ONLY: reads Mino with the read-only
 * token (MINO_URL, MINO_SITE, MINO_TOKEN, as games.functions.ts) and answers only a signed-in
 * agent: the session cookie is checked with the API (`GET /api/me` at API_URL, default
 * http://localhost:8080, the same API the dev proxy uses), so the team app's link isn't handed
 * to anyone who can reach this server.
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import {
	type AppDownloads,
	appDownloadResponse,
	toAppDownloads,
} from "./appDownloads";

const NONE: AppDownloads = { customer: null, team: null };
const TTL_MS = 30_000;
let cache: { apps: AppDownloads; at: number } | null = null;

const meSchema = z.object({ user: z.object({ role: z.string() }) });

async function isAgent(cookie: string | null): Promise<boolean> {
	if (!cookie) return false;
	const api = (process.env.API_URL?.trim() || "http://localhost:8080").replace(
		/\/+$/,
		"",
	);
	try {
		const res = await fetch(`${api}/api/me`, {
			headers: { Cookie: cookie, Accept: "application/json" },
			signal: AbortSignal.timeout(5000),
		});
		if (!res.ok) return false;
		return meSchema.parse(await res.json()).user.role === "agent";
	} catch {
		return false;
	}
}

export const getAppDownloads = createServerFn({ method: "GET" }).handler(
	async (): Promise<AppDownloads> => {
		if (!(await isAgent(getRequest().headers.get("cookie")))) {
			throw new Error("Agents only");
		}
		if (cache && Date.now() - cache.at < TTL_MS) return cache.apps;
		const url = process.env.MINO_URL?.trim().replace(/\/+$/, "");
		const site = process.env.MINO_SITE?.trim();
		const token = process.env.MINO_TOKEN?.trim();
		if (!url || !site || !token) return NONE;
		try {
			const res = await fetch(`${url}/api/${site}/app-download?populate=*`, {
				headers: {
					Authorization: `Bearer ${token}`,
					Accept: "application/json",
				},
				signal: AbortSignal.timeout(5000),
			});
			// 404: the type isn't set up in Mino yet, or nothing saved: no apps.
			if (res.status === 404) {
				cache = { apps: NONE, at: Date.now() };
				return NONE;
			}
			if (!res.ok) throw new Error(`Mino returned ${res.status}`);
			const apps = toAppDownloads(
				appDownloadResponse.parse(await res.json()).data,
			);
			cache = { apps, at: Date.now() };
			return apps;
		} catch (err) {
			console.warn(`app downloads: ${(err as Error).message}`);
			return cache?.apps ?? NONE;
		}
	},
);

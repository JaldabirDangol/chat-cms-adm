/**
 * Android app download on the website (/download), uploaded in Mino: single type `app-download`
 * (docs/api/cms-v1.md), stored wherever Mino keeps media (DigitalOcean Spaces in
 * production). Only the customer app: the team app's link never reaches the website, on any
 * site (owner, 2026-12-08); agents download it in the inbox (Download).
 * A file counts only if it is an http(s) link to an Android package. Mino down or the type
 * not set up yet → the last good links, or none: downloads never break the site.
 */
import { z } from "zod";
import { type MinoConfig, minoGet } from "../cms/mino";
import { safeHref } from "../cms/site";
import type { AppDownloads, AppFile } from "./format";

export const APK_MIME = "application/vnd.android.package-archive";

export type { AppDownloads, AppFile } from "./format";

const NONE: AppDownloads = { customer: null };

const mediaSchema = z
	.object({
		url: z.string(),
		mime: z.string(),
		size: z.number().nullable().optional(),
	})
	.nullable()
	.optional();

export const appDownloadSchema = z.object({
	customerApk: mediaSchema,
	customerVersion: z.string().nullable().optional(),
	teamApk: mediaSchema,
	teamVersion: z.string().nullable().optional(),
});
export type RawAppDownload = z.infer<typeof appDownloadSchema>;

export const appDownloadQuery = "app-download?populate=*";

function toFile(
	media: z.infer<typeof mediaSchema>,
	version: string | null | undefined,
): AppFile | null {
	if (!media || media.mime !== APK_MIME) return null;
	const url = safeHref(media.url, ["https:", "http:"]);
	if (!url) return null;
	return { url, version: version?.trim() || null, size: media.size ?? null };
}

/** What the website shows: the customer app only. */
export function toAppDownloads(raw: RawAppDownload): AppDownloads {
	return { customer: toFile(raw.customerApk, raw.customerVersion) };
}

/** Cached for 30 s like the rest of the site; the last good links when Mino fails. */
export function createDownloadsLoader(
	getConfig: () => MinoConfig | null,
	fetchImpl: typeof fetch = fetch,
	log: (msg: string) => void = (m) => console.warn(m),
	now: () => number = Date.now,
) {
	let lastGood: AppDownloads | null = null;
	let fetchedAt = 0;
	return async function loadDownloads(): Promise<AppDownloads> {
		if (lastGood && now() - fetchedAt < 30_000) return lastGood;
		try {
			const cfg = getConfig();
			if (!cfg) return NONE;
			const raw = await minoGet(
				cfg,
				appDownloadQuery,
				appDownloadSchema,
				fetchImpl,
			);
			lastGood = toAppDownloads(raw);
			fetchedAt = now();
			return lastGood;
		} catch (err) {
			log(`app downloads: ${(err as Error).message}`);
			if (lastGood) fetchedAt = now(); // don't ask a failing Mino on every page
			return lastGood ?? NONE;
		}
	};
}

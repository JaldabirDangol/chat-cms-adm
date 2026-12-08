/**
 * Android apps for agents (Settings → Android apps), uploaded in Mino → App downloads
 * (docs/api/cms-v1.md `app-download`). Pure part; the server function is in
 * appDownloads.functions.ts.
 */
import { z } from "zod";

export const APK_MIME = "application/vnd.android.package-archive";

export type AppFile = {
	url: string;
	version: string | null;
	size: number | null;
};
export type AppDownloads = { customer: AppFile | null; team: AppFile | null };

const media = z
	.object({
		url: z.string(),
		mime: z.string(),
		size: z.number().nullable().optional(),
	})
	.nullable()
	.optional();

export const appDownloadResponse = z.object({
	data: z.object({
		customerApk: media,
		customerVersion: z.string().nullable().optional(),
		teamApk: media,
		teamVersion: z.string().nullable().optional(),
	}),
});

function toFile(
	m: z.infer<typeof media>,
	version: string | null | undefined,
): AppFile | null {
	if (!m || m.mime !== APK_MIME) return null;
	try {
		const url = new URL(m.url);
		if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username)
			return null;
		return {
			url: url.href,
			version: version?.trim() || null,
			size: m.size ?? null,
		};
	} catch {
		return null;
	}
}

/** Agents see both apps on every site (the website shows the team app only on a dev site). */
export function toAppDownloads(
	raw: z.infer<typeof appDownloadResponse>["data"],
): AppDownloads {
	return {
		customer: toFile(raw.customerApk, raw.customerVersion),
		team: toFile(raw.teamApk, raw.teamVersion),
	};
}

/** "48.3 MB". */
export function formatSize(bytes: number): string {
	const mb = bytes / 1024 / 1024;
	return `${mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

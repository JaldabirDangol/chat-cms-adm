/** Client-safe parts of the app downloads (the loader in downloads.ts is server only). */

export type AppFile = {
	url: string;
	version: string | null;
	size: number | null;
};
/** The website offers only the customer app; the team app is in the agent inbox (owner, 2026-12-08). */
export type AppDownloads = { customer: AppFile | null };

/** "48.3 MB" (one decimal under 100 MB). */
export function formatSize(bytes: number): string {
	const mb = bytes / 1024 / 1024;
	return `${mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

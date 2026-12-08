/** Pure helpers for the Visitors pages of the web inbox and the team app (docs/api/visitors-v1.md). */

/** "NP" → "Nepal" in the viewer's language; the code itself if it has no name. */
export function countryName(code: string | null, locale?: string): string {
	if (!code) return "Unknown";
	try {
		return new Intl.DisplayNames(locale, { type: "region" }).of(code) ?? code;
	} catch {
		return code;
	}
}

const DEVICES: Record<string, string> = {
	mobile: "Phone",
	tablet: "Tablet",
	desktop: "Computer",
};
export const deviceName = (name: string | null) =>
	name ? (DEVICES[name] ?? name) : "Unknown";

/** Whole percent of total; "<1%" for a small share that isn't zero. */
export function share(value: number, total: number): string {
	if (total <= 0 || value <= 0) return "0%";
	const pct = (value / total) * 100;
	return pct < 1 ? "<1%" : `${Math.round(pct)}%`;
}

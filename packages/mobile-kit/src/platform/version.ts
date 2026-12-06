/**
 * Forced-update check (docs/phases/09-mobile-plan.md §5.3): `GET /api/app/config` names the
 * oldest app version the API still accepts; an older app asks the user to update. Pure, so
 * both apps share one tested rule.
 */

/** `[major, minor, patch]` from "x.y.z" (a leading "v" and a "-pre"/"+build" suffix are ignored), or null. */
export function parseVersion(value: string): [number, number, number] | null {
	const m = /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:[-+].*)?$/.exec(value.trim());
	if (!m) return null;
	return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Negative when a < b, 0 when equal, positive when a > b. Unparseable versions compare as 0.0.0. */
export function compareVersions(a: string, b: string): number {
	const pa = parseVersion(a) ?? [0, 0, 0];
	const pb = parseVersion(b) ?? [0, 0, 0];
	for (let i = 0; i < 3; i++) {
		const d = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (d !== 0) return d;
	}
	return 0;
}

/**
 * Whether this app must be updated before it can be used. Only a valid minimum above a
 * valid app version blocks: a malformed answer never locks people out.
 */
export function isUpdateRequired(
	appVersion: string,
	minVersion: string | null | undefined,
): boolean {
	if (!minVersion || !parseVersion(minVersion) || !parseVersion(appVersion)) {
		return false;
	}
	return compareVersions(appVersion, minVersion) < 0;
}

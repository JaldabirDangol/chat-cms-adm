/** Chat history retention helpers (docs/api/settings-v1.md). */

/** 3 → "3 months", 12 → "1 year", 24 → "2 years". */
export function retentionLabel(months: number): string {
	if (months % 12 === 0) {
		const years = months / 12;
		return years === 1 ? "1 year" : `${years} years`;
	}
	return months === 1 ? "1 month" : `${months} months`;
}

/**
 * True when going from `from` to `to` deletes more history than before: turning deletion
 * on, or making the limit shorter. Those need a typed confirmation.
 */
export function shortensRetention(
	from: number | null,
	to: number | null,
): boolean {
	if (to === null) return false;
	return from === null || to < from;
}

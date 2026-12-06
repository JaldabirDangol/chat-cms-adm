/** Live page helpers (docs/api/live-wins-v1.md). */

/**
 * Suggestions for a text field: `first` (e.g. games from Mino) in order, then `more`
 * (e.g. games already used in wins); trimmed, blanks dropped, case-insensitive duplicates
 * removed (the first spelling wins).
 */
export function mergeSuggestions(first: string[], more: string[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const raw of [...first, ...more]) {
		const v = raw.trim();
		const key = v.toLowerCase();
		if (!v || seen.has(key)) continue;
		seen.add(key);
		out.push(v);
	}
	return out;
}

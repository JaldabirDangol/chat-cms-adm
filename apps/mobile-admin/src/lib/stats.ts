/**
 * Pure helpers for the dashboard (docs/api/stats-v1.md). Copied from
 * apps/admin/src/lib/stats.ts; keep the two in step (candidate for chat-core).
 */

/** The browser's IANA time zone; UTC if the runtime can't tell. */
export function browserTimeZone(): string {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
	} catch {
		return "UTC";
	}
}

/** "<1 min", "12 min", "1 h 5 min", "2 d 3 h". */
export function formatDuration(seconds: number): string {
	const s = Math.max(0, Math.round(seconds));
	if (s < 60) return "<1 min";
	const min = Math.floor(s / 60);
	if (min < 60) return `${min} min`;
	const h = Math.floor(min / 60);
	if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
	const d = Math.floor(h / 24);
	return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

export type Delta = { diff: number; direction: "up" | "down" | "same" };

export function delta(current: number, previous: number): Delta {
	const diff = current - previous;
	return { diff, direction: diff > 0 ? "up" : diff < 0 ? "down" : "same" };
}

/**
 * Clean integer axis ticks from 0 that cover max: at most 5 ticks, steps of
 * 1, 2 or 5 × 10ⁿ. max 0 → [0, 1] so an empty chart still has a scale.
 */
export function niceTicks(max: number): number[] {
	if (max <= 0) return [0, 1];
	const rough = max / 4;
	const pow = 10 ** Math.floor(Math.log10(rough));
	const step =
		[1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough && s >= 1) ?? 1;
	const top = Math.ceil(max / step) * step;
	const ticks: number[] = [];
	for (let t = 0; t <= top; t += step) ticks.push(t);
	return ticks;
}

/** Index of the busiest hour, the earliest on a tie; null when all are zero. */
export function peakIndex(values: number[]): number | null {
	let best: number | null = null;
	for (let i = 0; i < values.length; i++) {
		if (values[i] > 0 && (best === null || values[i] > values[best])) best = i;
	}
	return best;
}

export const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** "2026-03-18" → a local Date at noon (safe from DST edges when formatting). */
export function dayDate(isoDay: string): Date {
	const [y, m, d] = isoDay.split("-").map(Number);
	return new Date(y, m - 1, d, 12);
}

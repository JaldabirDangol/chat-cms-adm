/** Live wins banner helpers (docs/api/live-wins-v1.md). */

/** Seconds for one full loop: steady reading speed whatever the number of wins. */
export function tickerSeconds(count: number): number {
	return Math.max(20, Math.round(count * 7));
}

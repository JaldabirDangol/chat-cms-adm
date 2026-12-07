/** Which page of a horizontal pager is (mostly) in view. */
export function pageAt(offset: number, width: number, count: number): number {
	if (width <= 0 || count <= 0) return 0;
	return Math.min(count - 1, Math.max(0, Math.round(offset / width)));
}

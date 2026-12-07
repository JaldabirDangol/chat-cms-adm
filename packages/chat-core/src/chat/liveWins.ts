/** Live wins: which customer a win is for (docs/api/live-wins-v1.md). */
import type { CustomerSummary } from "../api/schemas";

/**
 * The customer a suggested name stands for: the only one with exactly this name. Two
 * customers with the same name → none, so a win never shows the wrong person's picture.
 */
export function customerNamed(
	name: string,
	customers: readonly CustomerSummary[],
): CustomerSummary | null {
	const typed = name.trim();
	if (!typed) return null;
	const same = customers.filter((c) => c.name.trim() === typed);
	return same.length === 1 ? (same[0] ?? null) : null;
}

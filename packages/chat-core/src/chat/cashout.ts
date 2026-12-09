/** Cashout amounts: the API keeps whole cents (docs/api/cashout-v1.md). No currency is shown. */

export const MAX_CASHOUT_CENTS = 100_000_000;

/** "25", "25.5", "1,250.00" → cents; null when not a positive amount with at most 2 decimals. */
export function parseAmountCents(input: string): number | null {
	const t = input.trim().replace(/,/g, "");
	if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
	const [whole = "0", frac = ""] = t.split(".");
	const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
	return cents >= 1 && cents <= MAX_CASHOUT_CENTS ? cents : null;
}

/** 255000 → "2,550.00". */
export function formatAmount(cents: number): string {
	return (cents / 100).toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	});
}

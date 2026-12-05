/** Only same-site relative paths; anything else falls back to `/chat`. */
export function safeRedirect(path: string | null | undefined): string {
	if (!path || !path.startsWith("/") || path.startsWith("//")) return "/chat";
	if (path.includes("\\")) return "/chat";
	return path;
}

export function googleStartHref(redirect = "/chat"): string {
	const params = new URLSearchParams({ redirect: safeRedirect(redirect) });
	return `/api/auth/google/start?${params}`;
}

/** Same-origin WebSocket URL: ws:// on http, wss:// on https. */
export function socketUrl(loc: Pick<Location, "protocol" | "host">): string {
	const proto = loc.protocol === "https:" ? "wss:" : "ws:";
	return `${proto}//${loc.host}/api/ws`;
}

/**
 * Exponential backoff with jitter. Attempt 0 → ~0.5 s, doubling up to a 15 s
 * cap; the delay is randomised into [50%, 100%] of the step to avoid
 * reconnect stampedes.
 */
export function backoffDelay(
	attempt: number,
	random: () => number = Math.random,
	base = 500,
	cap = 15_000,
): number {
	const step = Math.min(cap, base * 2 ** Math.max(0, attempt));
	return Math.round(step / 2 + random() * (step / 2));
}

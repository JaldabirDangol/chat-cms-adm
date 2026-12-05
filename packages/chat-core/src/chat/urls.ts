/** Only same-site relative paths; anything else falls back to `/chat`. */
export function safeRedirect(path: string | null | undefined): string {
	if (!path || !path.startsWith("/") || path.startsWith("//")) return "/chat";
	if (path.includes("\\")) return "/chat";
	return path;
}

/**
 * Start Google sign-in. `app: "admin"` makes the API use the dashboard's
 * callback and send the agent back into apps/admin (docs/api/agent-v1.md).
 */
export function googleStartHref(
	redirect = "/chat",
	app: "web" | "admin" = "web",
): string {
	const params = new URLSearchParams();
	if (app === "admin") params.set("app", "admin");
	params.set("redirect", safeRedirect(redirect));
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

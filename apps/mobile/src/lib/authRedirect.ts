/**
 * The customer app's Google sign-in URLs (docs/api/chat-v1.md "Auth endpoints"): where the
 * auth session starts, and what the API's redirect back into the app means.
 */

/** The deep link the API redirects to after Google (scheme `lqzone`, app.json). */
export const AUTH_RETURN_URL = "lqzone://auth";

/** `${api}/api/auth/google/start?app=mobile&challenge=…` */
export function googleStartUrl(apiBase: string, challenge: string): string {
	const base = apiBase.replace(/\/+$/, "");
	const q = new URLSearchParams({ app: "mobile", challenge });
	return `${base}/api/auth/google/start?${q}`;
}

export type AuthRedirect =
	| { kind: "code"; code: string }
	| { kind: "error" }
	/** Not our redirect (another scheme/host) or unreadable. */
	| { kind: "invalid" };

/**
 * `lqzone://auth?code=…` → code; `lqzone://auth?error=1` → error. Anything else is
 * invalid. An error wins over a code; a code must be a plausible token (no spaces, ≤ 512).
 */
export function parseAuthRedirect(url: string): AuthRedirect {
	const m = /^lqzone:\/\/auth\/?(?:\?([^#]*))?(?:#.*)?$/i.exec(url.trim());
	if (!m) return { kind: "invalid" };
	const params = new URLSearchParams(m[1] ?? "");
	if (params.has("error")) return { kind: "error" };
	const code = params.get("code");
	if (code && /^[A-Za-z0-9\-._~]{1,512}$/.test(code)) {
		return { kind: "code", code };
	}
	return { kind: "invalid" };
}

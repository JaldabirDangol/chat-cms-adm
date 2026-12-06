/**
 * The app's auth calls (docs/api/chat-v1.md "Auth endpoints"): the Google handoff
 * exchange and developer sign-in both return the session token in the body (never a
 * cookie), plus `/api/app/config` for the forced-update check. Everything else goes
 * through chat-core's endpoints.
 */
import {
	devLoginMobile,
	mobileExchange,
	type TokenResponse,
} from "@lqz/chat-core/api/mobileAuth";
import { API_URL, CLIENT_HEADER, DEVICE_NAME } from "../config";

export {
	type AppConfig,
	appConfigSchema,
	getAppConfig,
	type TokenResponse,
	tokenResponseSchema,
} from "@lqz/chat-core/api/mobileAuth";

/** Trade the one-time handoff code + PKCE verifier for a mobile session. */
export function exchangeCode(
	code: string,
	verifier: string,
): Promise<TokenResponse> {
	return mobileExchange(code, verifier, DEVICE_NAME);
}

/** Development only (`DEV_LOGIN=true` on the API): any email, mobile session. */
export function devSignIn(email: string, name: string): Promise<TokenResponse> {
	return devLoginMobile(email, name, DEVICE_NAME);
}

/**
 * Revoke one specific session (used when an agent account signs in to the customer app:
 * the token is never kept). Best effort.
 */
export async function revokeToken(token: string): Promise<void> {
	try {
		await fetch(`${API_URL.replace(/\/+$/, "")}/api/auth/logout`, {
			method: "POST",
			credentials: "omit",
			headers: { Authorization: `Bearer ${token}`, "X-Client": CLIENT_HEADER },
		});
	} catch {
		// The session expires on its own.
	}
}

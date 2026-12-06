/**
 * The team app's auth calls (docs/api/chat-v1.md "Auth endpoints"): agent email +
 * password with `client: "mobile"` and the development sign-in both return the session
 * token in the body (never a cookie). Everything else goes through chat-core.
 */
import {
	devLoginMobile,
	passwordLoginMobile,
	type TokenResponse,
} from "@lqz/chat-core/api/mobileAuth";
import { API_URL, CLIENT_HEADER, DEVICE_NAME } from "../config";

export {
	getAppConfig,
	type TokenResponse,
} from "@lqz/chat-core/api/mobileAuth";

export function passwordSignIn(
	email: string,
	password: string,
): Promise<TokenResponse> {
	return passwordLoginMobile(email, password, DEVICE_NAME);
}

/** Development only (`DEV_LOGIN=true` on the API): an agent email, mobile session. */
export function devSignIn(email: string, name: string): Promise<TokenResponse> {
	return devLoginMobile(email, name, DEVICE_NAME);
}

/** Revoke one specific session (a customer account signed in here). Best effort. */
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

/**
 * "Continue with Google" on the phone (docs/phases/09-mobile-plan.md §5.2): PKCE pair →
 * the API's Google flow in an auth session (Custom Tab on Android, the system sheet on
 * iOS) → `lqzone://auth?code=…` → exchange code + verifier for a session token. The token
 * never appears in a URL; a stolen code is useless without the verifier.
 */
import { isApiError } from "@lqz/chat-core/api/client";
import { CryptoDigestAlgorithm, digest, getRandomBytes } from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import { API_URL } from "../config";
import {
	AUTH_RETURN_URL,
	googleStartUrl,
	parseAuthRedirect,
} from "../lib/authRedirect";
import { createPkce } from "../lib/pkce";
import { SIGN_IN_FAILED } from "../lib/session";
import { exchangeCode, type TokenResponse } from "./api";

export type GoogleSignInResult =
	| { kind: "signedIn"; session: TokenResponse }
	| { kind: "cancelled" }
	| { kind: "failed"; message: string };

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
	const pkce = await createPkce(getRandomBytes, (data) =>
		digest(CryptoDigestAlgorithm.SHA256, new Uint8Array(data)),
	);
	let result: WebBrowser.WebBrowserAuthSessionResult;
	try {
		result = await WebBrowser.openAuthSessionAsync(
			googleStartUrl(API_URL, pkce.challenge),
			AUTH_RETURN_URL,
			{ showInRecents: false },
		);
	} catch {
		return { kind: "failed", message: "Couldn’t open the sign-in page." };
	}
	if (result.type !== "success") return { kind: "cancelled" };

	const redirect = parseAuthRedirect(result.url);
	if (redirect.kind !== "code") {
		return { kind: "failed", message: SIGN_IN_FAILED };
	}
	try {
		const session = await exchangeCode(redirect.code, pkce.verifier);
		return { kind: "signedIn", session };
	} catch (e) {
		if (isApiError(e)) {
			if (e.code === "network" || e.isUnavailable) {
				return {
					kind: "failed",
					message: "Couldn’t reach the chat service. Check your connection.",
				};
			}
			if (e.status === 429) {
				return {
					kind: "failed",
					message: "Too many attempts. Please wait a minute and try again.",
				};
			}
			return { kind: "failed", message: e.message || SIGN_IN_FAILED };
		}
		return { kind: "failed", message: SIGN_IN_FAILED };
	}
}

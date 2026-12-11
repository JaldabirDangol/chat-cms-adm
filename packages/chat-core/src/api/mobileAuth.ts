/**
 * Sign-in calls of the mobile apps (docs/api/chat-v1.md "Auth endpoints"). Each returns the
 * session token in the body, never a cookie; the app keeps it and sends it as
 * `Authorization: Bearer` (see platform.ts). Both apps must also send
 * `X-Client: lqz-mobile/…`, or the API's Origin check rejects these cookieless requests.
 */
import { z } from "zod";
import { apiFetch } from "./client";
import { userSchema } from "./schemas";

export const tokenResponseSchema = z.object({
	token: z.string().min(16),
	user: userSchema,
});
export type TokenResponse = z.infer<typeof tokenResponseSchema>;

/** Customer app: trade the one-time Google handoff code + PKCE verifier for a session. */
export function mobileExchange(
	code: string,
	verifier: string,
	deviceName: string,
): Promise<TokenResponse> {
	return apiFetch("/api/auth/mobile/exchange", tokenResponseSchema, {
		method: "POST",
		body: { code, verifier, deviceName },
	});
}

/** Development only (`DEV_LOGIN=true` on the API): any email, mobile session. */
export function devLoginMobile(
	email: string,
	name: string,
	deviceName: string,
): Promise<TokenResponse> {
	return apiFetch("/api/auth/dev-login", tokenResponseSchema, {
		method: "POST",
		body: { email, name, client: "mobile", deviceName },
	});
}

/** Team app: the agent email + password login, mobile session. */
export function passwordLoginMobile(
	email: string,
	password: string,
	deviceName: string,
): Promise<TokenResponse> {
	return apiFetch("/api/auth/password", tokenResponseSchema, {
		method: "POST",
		body: { email, password, client: "mobile", deviceName },
	});
}

export const appConfigSchema = z.object({
	minVersion: z.object({ customer: z.string(), team: z.string() }),
	/** Customer APK link from Mino, for the update screen; absent from older APIs. */
	download: z.object({ customer: z.string().nullable() }).optional(),
});
export type AppConfig = z.infer<typeof appConfigSchema>;

/** Oldest app versions the API still accepts (forced-update check). */
export function getAppConfig(signal?: AbortSignal): Promise<AppConfig> {
	return apiFetch("/api/app/config", appConfigSchema, { signal });
}

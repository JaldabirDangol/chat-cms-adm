/**
 * Sign-in state of the team app, as a pure reducer (tested with bun). Same shape as the
 * customer app's (apps/mobile/src/lib/session.ts), for agents: the session token is the
 * API's bearer token from the agent email + password login with `client: "mobile"`
 * (docs/api/chat-v1.md "Auth"), stored in SecureStore with the last known user.
 */
import { type User, userSchema } from "@lqz/chat-core/api/schemas";
import { z } from "zod";

export type SignedOutReason =
	/** The API answered 401: the session ended (expired, revoked, password changed). */
	| "expired"
	/** Someone signed this phone out from the device list. */
	| "revoked"
	/** The agent signed out. */
	| "signedOut";

export type SessionState =
	| { status: "loading" }
	| { status: "signedOut"; reason: SignedOutReason | null }
	| {
			status: "signedIn";
			token: string;
			user: User;
			/** Opened from storage (cold start), not from a sign-in just now. */
			restored: boolean;
	  };

export type SessionEvent =
	| { type: "restored"; session: StoredSession | null }
	| { type: "signedIn"; token: string; user: User }
	| { type: "userUpdated"; user: User }
	| { type: "unauthorized" }
	| { type: "signedOut"; reason: Exclude<SignedOutReason, "expired"> };

export const initialSession: SessionState = { status: "loading" };

export function sessionReducer(
	state: SessionState,
	event: SessionEvent,
): SessionState {
	switch (event.type) {
		case "restored":
			if (state.status !== "loading") return state; // a sign-in already won
			return event.session
				? { status: "signedIn", ...event.session, restored: true }
				: { status: "signedOut", reason: null };
		case "signedIn":
			return {
				status: "signedIn",
				token: event.token,
				user: event.user,
				restored: false,
			};
		case "userUpdated":
			if (state.status !== "signedIn" || state.user.id !== event.user.id) {
				return state;
			}
			return { ...state, user: event.user };
		case "unauthorized":
			return state.status === "signedIn"
				? { status: "signedOut", reason: "expired" }
				: state;
		case "signedOut":
			return { status: "signedOut", reason: event.reason };
	}
}

export type StoredSession = { token: string; user: User };

const storedSchema = z.object({
	v: z.literal(1),
	token: z.string().min(16).max(512),
	user: userSchema,
});

export function serializeSession(s: StoredSession): string {
	return JSON.stringify({ v: 1, token: s.token, user: s.user });
}

/** Back from SecureStore; null when missing, corrupt or from an unknown format. */
export function parseStoredSession(raw: string | null): StoredSession | null {
	if (!raw) return null;
	let json: unknown;
	try {
		json = JSON.parse(raw);
	} catch {
		return null;
	}
	const parsed = storedSchema.safeParse(json);
	return parsed.success
		? { token: parsed.data.token, user: parsed.data.user }
		: null;
}

/** Agents only: the team app refuses customer accounts (they use the customer app). */
export function isAgent(user: User): boolean {
	return user.role === "agent";
}

export const NOT_AN_AGENT =
	"This app is for the team. Customers use the Lucy’s Queen Zone app.";

/** Text on the sign-in screen after the app signed someone out, or null. */
export function signedOutNotice(reason: SignedOutReason | null): string | null {
	switch (reason) {
		case "expired":
			return "You were signed out. Please sign in again.";
		case "revoked":
			return "This phone was signed out.";
		default:
			return null;
	}
}

/** The message for a failed password sign-in (status from the API error). */
export function signInError(status: number | null, message?: string): string {
	if (status === 401) return "Wrong email or password.";
	if (status === 429) return "Too many attempts. Wait a minute and try again.";
	if (status === 403 || status === 404)
		return "Password sign-in isn’t available on this server.";
	if (status === 0 || status === null || status >= 500)
		return "Couldn’t reach the server. Check your connection.";
	return message || "Sign-in failed. Please try again.";
}

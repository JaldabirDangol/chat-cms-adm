/**
 * Sign-in state of the customer app, as a pure reducer (tested with bun). The session
 * token is the API's bearer token (docs/api/chat-v1.md "Auth"); it lives in SecureStore
 * together with the last known user, so the app opens straight into the chat from the
 * stored session and checks it with the API in the background.
 */
import { type User, userSchema } from "@lqz/chat-core/api/schemas";
import { z } from "zod";

export type SignedOutReason =
	/** The API answered 401: the session ended (expired, revoked, signed out elsewhere). */
	| "expired"
	/** The customer deleted their account. */
	| "deleted"
	/** The customer signed out. */
	| "signedOut";

export type SessionState =
	| { status: "loading" }
	| { status: "signedOut"; reason: SignedOutReason | null }
	| { status: "signedIn"; token: string; user: User };

export type SessionEvent =
	/** Startup: what SecureStore held (null = nothing or unreadable). */
	| { type: "restored"; session: StoredSession | null }
	| { type: "signedIn"; token: string; user: User }
	/** Fresh user data for the signed-in user (from /api/me, avatar changes, …). */
	| { type: "userUpdated"; user: User }
	/** Any request answered 401. */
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
				? { status: "signedIn", ...event.session }
				: { status: "signedOut", reason: null };
		case "signedIn":
			return { status: "signedIn", token: event.token, user: event.user };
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

/** What goes into SecureStore. */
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

/** Customers only: the customer app refuses agent accounts (they use the team app). */
export function isCustomer(user: User): boolean {
	return user.role === "customer";
}

/** Text on the sign-in screen after the app signed someone out, or null. */
export function signedOutNotice(reason: SignedOutReason | null): string | null {
	switch (reason) {
		case "expired":
			return "You were signed out. Please sign in again.";
		case "deleted":
			return "Your account was deleted.";
		default:
			return null;
	}
}

/** What an auth-session result means for the sign-in screen. */
export type AuthSessionOutcome =
	| { kind: "code"; code: string }
	/** Closed by the user: nothing to show. */
	| { kind: "cancelled" }
	| { kind: "failed"; message: string };

export const SIGN_IN_FAILED = "Sign-in didn’t finish. Please try again.";

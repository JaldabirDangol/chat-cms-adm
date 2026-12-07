/**
 * The team app's sign-in state (src/lib/session.ts reducer) with its side effects, like
 * the customer app's: the token in SecureStore and in chat-core's memory, a background
 * check of the stored session (`/api/me`), and local sign-out on any 401. Customer
 * accounts are refused (their token is revoked at once).
 */
import { isApiError } from "@lqz/chat-core/api/client";
import { getMe, logout } from "@lqz/chat-core/api/endpoints";
import type { User } from "@lqz/chat-core/api/schemas";
import { outboxStorageKey } from "@lqz/chat-core/chat/outbox";
import { chatKeys } from "@lqz/chat-core/chat/queries";
import { clearOpenedFiles } from "@lqz/mobile-kit/chat";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useReducer,
	useRef,
} from "react";
import { AppState } from "react-native";
import { alerts } from "../alerts";
import {
	initialSession,
	isAgent,
	NOT_AN_AGENT,
	type SessionState,
	type SignedOutReason,
	sessionReducer,
} from "../lib/session";
import { setSessionToken } from "../platform";
import { appStorage } from "../storage";
import { revokeToken, type TokenResponse } from "./api";
import { clearSession, loadSession, saveSession } from "./tokenStore";

type SessionApi = {
	state: SessionState;
	/** Store a new session. Returns an error message for accounts the app refuses. */
	signIn: (session: TokenResponse) => Promise<string | null>;
	/** Revoke the session on the server (best effort), then forget it here. */
	signOut: () => Promise<void>;
	/** This phone's session was revoked from the device list: forget it. */
	revoked: () => void;
	unauthorized: () => void;
};

const SessionContext = createContext<SessionApi | null>(null);

export function useSession(): SessionApi {
	const ctx = useContext(SessionContext);
	if (!ctx) throw new Error("useSession outside SessionProvider");
	return ctx;
}

/** The signed-in agent (only inside signed-in screens). */
export function useUser(): User {
	const { state } = useSession();
	if (state.status !== "signedIn") throw new Error("Not signed in");
	return state.user;
}

/** Registered by the QueryClient's caches so any 401 signs out (see queryClient.ts). */
export const unauthorizedHandler: { current: () => void } = {
	current: () => {},
};

export function SessionProvider({ children }: { children: ReactNode }) {
	const [state, dispatch] = useReducer(sessionReducer, initialSession);
	const qc = useQueryClient();
	const stateRef = useRef(state);
	stateRef.current = state;

	useEffect(() => {
		let cancelled = false;
		void loadSession().then((session) => {
			if (cancelled) return;
			if (session && !isAgent(session.user)) {
				void clearSession();
				dispatch({ type: "restored", session: null });
				return;
			}
			if (stateRef.current.status === "loading") {
				setSessionToken(session?.token ?? null);
			}
			dispatch({ type: "restored", session });
		});
		return () => {
			cancelled = true;
		};
	}, []);

	const status = state.status;
	useEffect(() => {
		if (status !== "loading") alerts.setSignedIn(status === "signedIn");
	}, [status]);

	const forget = useCallback(
		(reason: SignedOutReason, userId?: string) => {
			setSessionToken(null);
			void clearSession();
			alerts.clearAll();
			clearOpenedFiles();
			// Replies queued on this phone are not sent by whoever signs in next; after a
			// 401 they stay (stored per user) for the same login.
			if (userId && reason !== "expired") {
				appStorage.removeItem(outboxStorageKey(userId));
			}
			qc.cancelQueries();
			qc.clear();
			if (reason === "expired") dispatch({ type: "unauthorized" });
			else dispatch({ type: "signedOut", reason });
		},
		[qc],
	);

	const unauthorized = useCallback(() => {
		if (stateRef.current.status === "signedIn") forget("expired");
	}, [forget]);

	useEffect(() => {
		unauthorizedHandler.current = unauthorized;
		return () => {
			unauthorizedHandler.current = () => {};
		};
	}, [unauthorized]);

	const signIn = useCallback(
		async ({ token, user }: TokenResponse): Promise<string | null> => {
			if (!isAgent(user)) {
				void revokeToken(token);
				return NOT_AN_AGENT;
			}
			qc.clear();
			setSessionToken(token);
			dispatch({ type: "signedIn", token, user });
			try {
				await saveSession({ token, user });
			} catch {
				// Still signed in for this run; the next launch asks again.
			}
			// Hearing about new customer messages is what this app is for.
			void alerts.askOnce();
			return null;
		},
		[qc],
	);

	const signOut = useCallback(async () => {
		const s = stateRef.current;
		if (s.status !== "signedIn") return;
		try {
			await logout();
		} catch {
			// Offline or already ended: forgetting the token here is what matters.
		}
		forget("signedOut", s.user.id);
	}, [forget]);

	const revoked = useCallback(() => {
		const s = stateRef.current;
		if (s.status === "signedIn") forget("revoked", s.user.id);
	}, [forget]);

	const signedIn = state.status === "signedIn";
	const me = useQuery({
		queryKey: chatKeys.me,
		queryFn: ({ signal }) => getMe(signal),
		enabled: signedIn,
		staleTime: 60_000,
		retry: (count, e) =>
			isApiError(e) && !e.isUnavailable ? false : count < 1,
	});
	const refetchMe = me.refetch;
	useEffect(() => {
		if (!signedIn) return;
		const sub = AppState.addEventListener("change", (s) => {
			if (s === "active") void refetchMe();
		});
		return () => sub.remove();
	}, [signedIn, refetchMe]);
	useEffect(() => {
		if (!signedIn || me.data === undefined) return;
		const s = stateRef.current;
		if (me.data === null) unauthorized();
		else if (!isAgent(me.data)) forget("signedOut");
		else if (s.status === "signedIn" && s.user.id === me.data.id) {
			dispatch({ type: "userUpdated", user: me.data });
			void saveSession({ token: s.token, user: me.data }).catch(() => {});
		}
	}, [signedIn, me.data, unauthorized, forget]);

	const api = useMemo<SessionApi>(
		() => ({ state, signIn, signOut, revoked, unauthorized }),
		[state, signIn, signOut, revoked, unauthorized],
	);

	return (
		<SessionContext.Provider value={api}>{children}</SessionContext.Provider>
	);
}

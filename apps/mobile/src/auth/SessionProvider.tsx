/**
 * The app's sign-in state (src/lib/session.ts reducer) with its side effects: the token
 * in SecureStore and in chat-core's memory, a background check of the stored session
 * (`/api/me`), and local sign-out on any 401 (docs/phases/09-mobile-plan.md §5.1: mobile
 * sessions slide, so a 401 means the session really ended).
 */
import { isApiError } from "@lqz/chat-core/api/client";
import { deleteAccount, getMe, logout } from "@lqz/chat-core/api/endpoints";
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
	isCustomer,
	type SessionState,
	sessionReducer,
} from "../lib/session";
import { setSessionToken } from "../platform";
import { appStorage } from "../storage";
import { revokeToken, type TokenResponse } from "./api";
import { clearSession, loadSession, saveSession } from "./tokenStore";

export const NOT_A_CUSTOMER =
	"This app is for customers. Team members use the team app.";

type SessionApi = {
	state: SessionState;
	/** Store a new session. Returns an error message for accounts the app refuses. */
	signIn: (session: TokenResponse) => Promise<string | null>;
	/** Revoke the session on the server (best effort), then forget it here. */
	signOut: () => Promise<void>;
	/** Delete the account (throws ApiError on failure), then forget everything. */
	deleteAccount: () => Promise<void>;
	/** A request answered 401: forget the session (no server call: it already ended). */
	unauthorized: () => void;
	updateUser: (user: User) => void;
};

const SessionContext = createContext<SessionApi | null>(null);

export function useSession(): SessionApi {
	const ctx = useContext(SessionContext);
	if (!ctx) throw new Error("useSession outside SessionProvider");
	return ctx;
}

/** The signed-in user (only inside signed-in screens). */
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

	// Startup: the stored session opens the app at once; /api/me confirms it below.
	useEffect(() => {
		let cancelled = false;
		void loadSession().then((session) => {
			if (cancelled) return;
			if (session && !isCustomer(session.user)) {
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
		(reason: "expired" | "signedOut" | "deleted", userId?: string) => {
			setSessionToken(null);
			void clearSession();
			alerts.clearAll();
			clearOpenedFiles();
			// A message queued while signed in must not be sent by the next person to
			// sign in on this phone; after a 401 it stays (stored per user) and is sent
			// once the same person signs in again.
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
			if (!isCustomer(user)) {
				void revokeToken(token);
				return NOT_A_CUSTOMER;
			}
			qc.clear();
			setSessionToken(token);
			dispatch({ type: "signedIn", token, user });
			try {
				await saveSession({ token, user });
			} catch {
				// Still signed in for this run; the next launch asks again.
			}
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

	const removeAccount = useCallback(async () => {
		const s = stateRef.current;
		if (s.status !== "signedIn") return;
		await deleteAccount();
		forget("deleted", s.user.id);
	}, [forget]);

	const updateUser = useCallback((user: User) => {
		const s = stateRef.current;
		if (s.status !== "signedIn" || s.user.id !== user.id) return;
		dispatch({ type: "userUpdated", user });
		void saveSession({ token: s.token, user }).catch(() => {});
	}, []);

	// Check the session with the API: on open, every minute while used, on resume.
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
		if (me.data === null) unauthorized();
		else if (!isCustomer(me.data)) forget("signedOut");
		else updateUser(me.data);
	}, [signedIn, me.data, unauthorized, updateUser, forget]);

	const api = useMemo<SessionApi>(
		() => ({
			state,
			signIn,
			signOut,
			deleteAccount: removeAccount,
			unauthorized,
			updateUser,
		}),
		[state, signIn, signOut, removeAccount, unauthorized, updateUser],
	);

	return (
		<SessionContext.Provider value={api}>{children}</SessionContext.Provider>
	);
}

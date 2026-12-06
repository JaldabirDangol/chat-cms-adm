import { describe, expect, test } from "bun:test";
import type { User } from "@lqz/chat-core/api/schemas";
import {
	initialSession,
	isAgent,
	parseStoredSession,
	type SessionState,
	serializeSession,
	sessionReducer,
	signedOutNotice,
	signInError,
} from "./session";

const agent: User = {
	id: "a1",
	email: "agent@example.com",
	name: "Agent",
	avatarUrl: null,
	role: "agent",
	customAvatar: false,
};
const token = "t".repeat(43);

describe("sessionReducer", () => {
	test("restored session is marked restored (the app locks it); a fresh sign-in isn't", () => {
		expect(
			sessionReducer(initialSession, {
				type: "restored",
				session: { token, user: agent },
			}),
		).toEqual({ status: "signedIn", token, user: agent, restored: true });
		expect(
			sessionReducer(initialSession, { type: "signedIn", token, user: agent }),
		).toEqual({ status: "signedIn", token, user: agent, restored: false });
		expect(
			sessionReducer(initialSession, { type: "restored", session: null }),
		).toEqual({ status: "signedOut", reason: null });
	});

	test("a late restore never overrides a sign-in", () => {
		const s = sessionReducer(initialSession, {
			type: "signedIn",
			token,
			user: agent,
		});
		expect(sessionReducer(s, { type: "restored", session: null })).toBe(s);
	});

	test("401 → expired; revoked and signed out keep their reason", () => {
		const s: SessionState = {
			status: "signedIn",
			token,
			user: agent,
			restored: false,
		};
		expect(sessionReducer(s, { type: "unauthorized" })).toEqual({
			status: "signedOut",
			reason: "expired",
		});
		expect(sessionReducer(s, { type: "signedOut", reason: "revoked" })).toEqual(
			{ status: "signedOut", reason: "revoked" },
		);
		expect(sessionReducer(initialSession, { type: "unauthorized" })).toBe(
			initialSession,
		);
	});

	test("userUpdated only for the same user", () => {
		const s: SessionState = {
			status: "signedIn",
			token,
			user: agent,
			restored: true,
		};
		const renamed = { ...agent, name: "Agent 2" };
		expect(sessionReducer(s, { type: "userUpdated", user: renamed })).toEqual({
			...s,
			user: renamed,
		});
		expect(
			sessionReducer(s, { type: "userUpdated", user: { ...agent, id: "x" } }),
		).toBe(s);
	});
});

test("stored session round trip; corrupt → null", () => {
	expect(parseStoredSession(serializeSession({ token, user: agent }))).toEqual({
		token,
		user: agent,
	});
	expect(parseStoredSession(null)).toBeNull();
	expect(parseStoredSession("{")).toBeNull();
	expect(
		parseStoredSession(JSON.stringify({ v: 2, token, user: agent })),
	).toBeNull();
});

test("only agents use the team app", () => {
	expect(isAgent(agent)).toBe(true);
	expect(isAgent({ ...agent, role: "customer" })).toBe(false);
});

test("notices and sign-in errors", () => {
	expect(signedOutNotice("expired")).toContain("signed out");
	expect(signedOutNotice("revoked")).toBe("This phone was signed out.");
	expect(signedOutNotice("signedOut")).toBeNull();
	expect(signInError(401)).toBe("Wrong email or password.");
	expect(signInError(429)).toContain("Too many attempts");
	expect(signInError(404)).toContain("isn’t available");
	expect(signInError(0)).toContain("Couldn’t reach");
	expect(signInError(503)).toContain("Couldn’t reach");
	expect(signInError(422, "Enter a valid email address.")).toBe(
		"Enter a valid email address.",
	);
});

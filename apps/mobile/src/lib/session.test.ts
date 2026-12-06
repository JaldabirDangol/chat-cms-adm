import { describe, expect, test } from "bun:test";
import type { User } from "@lqz/chat-core/api/schemas";
import {
	initialSession,
	isCustomer,
	parseStoredSession,
	type SessionState,
	serializeSession,
	sessionReducer,
	signedOutNotice,
} from "./session";

const user: User = {
	id: "u1",
	email: "a@example.com",
	name: "Ann",
	avatarUrl: null,
	role: "customer",
	customAvatar: false,
};
const token = "t".repeat(43);
const signedIn: SessionState = { status: "signedIn", token, user };

describe("sessionReducer", () => {
	test("restored: stored session → signed in, nothing → signed out", () => {
		expect(
			sessionReducer(initialSession, {
				type: "restored",
				session: { token, user },
			}),
		).toEqual(signedIn);
		expect(
			sessionReducer(initialSession, { type: "restored", session: null }),
		).toEqual({ status: "signedOut", reason: null });
	});

	test("a late restore never overrides a sign-in that already happened", () => {
		const s = sessionReducer(initialSession, {
			type: "signedIn",
			token: "n".repeat(43),
			user,
		});
		expect(sessionReducer(s, { type: "restored", session: null })).toBe(s);
	});

	test("401 while signed in → signed out as expired; ignored otherwise", () => {
		expect(sessionReducer(signedIn, { type: "unauthorized" })).toEqual({
			status: "signedOut",
			reason: "expired",
		});
		const out: SessionState = { status: "signedOut", reason: "signedOut" };
		expect(sessionReducer(out, { type: "unauthorized" })).toBe(out);
		expect(sessionReducer(initialSession, { type: "unauthorized" })).toBe(
			initialSession,
		);
	});

	test("userUpdated only for the same signed-in user", () => {
		const renamed = { ...user, name: "Annie" };
		expect(
			sessionReducer(signedIn, { type: "userUpdated", user: renamed }),
		).toEqual({ ...signedIn, user: renamed });
		const other = { ...user, id: "u2" };
		expect(sessionReducer(signedIn, { type: "userUpdated", user: other })).toBe(
			signedIn,
		);
	});

	test("sign out and delete keep their reason", () => {
		expect(
			sessionReducer(signedIn, { type: "signedOut", reason: "deleted" }),
		).toEqual({ status: "signedOut", reason: "deleted" });
		expect(signedOutNotice("deleted")).toBe("Your account was deleted.");
		expect(signedOutNotice("expired")).toContain("signed out");
		expect(signedOutNotice("signedOut")).toBeNull();
		expect(signedOutNotice(null)).toBeNull();
	});
});

describe("stored session", () => {
	test("round trip", () => {
		expect(parseStoredSession(serializeSession({ token, user }))).toEqual({
			token,
			user,
		});
	});

	test("missing, corrupt or unknown formats are null", () => {
		expect(parseStoredSession(null)).toBeNull();
		expect(parseStoredSession("")).toBeNull();
		expect(parseStoredSession("{not json")).toBeNull();
		expect(parseStoredSession(JSON.stringify({ token, user }))).toBeNull();
		expect(
			parseStoredSession(JSON.stringify({ v: 2, token, user })),
		).toBeNull();
		expect(
			parseStoredSession(JSON.stringify({ v: 1, token: "short", user })),
		).toBeNull();
		expect(
			parseStoredSession(JSON.stringify({ v: 1, token, user: { id: 1 } })),
		).toBeNull();
	});
});

test("only customers use the customer app", () => {
	expect(isCustomer(user)).toBe(true);
	expect(isCustomer({ ...user, role: "agent" })).toBe(false);
});

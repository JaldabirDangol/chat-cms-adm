import { describe, expect, test } from "bun:test";
import { googleStartUrl, parseAuthRedirect } from "./authRedirect";

describe("googleStartUrl", () => {
	test("app=mobile and the challenge, encoded", () => {
		expect(googleStartUrl("http://localhost:8080/", "abc-_")).toBe(
			"http://localhost:8080/api/auth/google/start?app=mobile&challenge=abc-_",
		);
		const u = new URL(googleStartUrl("https://x.test", "a+b"));
		expect(u.searchParams.get("challenge")).toBe("a+b");
	});
});

describe("parseAuthRedirect", () => {
	test("code", () => {
		expect(parseAuthRedirect("lqzone://auth?code=Abc_123-x.y~z")).toEqual({
			kind: "code",
			code: "Abc_123-x.y~z",
		});
		expect(parseAuthRedirect("lqzone://auth/?code=abc#frag")).toEqual({
			kind: "code",
			code: "abc",
		});
	});

	test("error, even next to a code", () => {
		expect(parseAuthRedirect("lqzone://auth?error=1")).toEqual({
			kind: "error",
		});
		expect(parseAuthRedirect("lqzone://auth?code=abc&error=1")).toEqual({
			kind: "error",
		});
	});

	test("anything else is invalid", () => {
		for (const url of [
			"",
			"lqzone://auth",
			"lqzone://auth?code=",
			"lqzone://auth?code=has space",
			"lqzone://other?code=abc",
			"lqzone-team://auth?code=abc",
			"https://evil.test/auth?code=abc",
			`lqzone://auth?code=${"a".repeat(513)}`,
		]) {
			expect(parseAuthRedirect(url)).toEqual({ kind: "invalid" });
		}
	});
});

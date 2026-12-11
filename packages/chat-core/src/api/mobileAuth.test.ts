import { afterEach, describe, expect, test } from "bun:test";
import {
	devLoginMobile,
	getAppConfig,
	mobileExchange,
	passwordLoginMobile,
} from "./mobileAuth";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const user = {
	id: "u1",
	email: "a@b.co",
	name: "A",
	avatarUrl: null,
	role: "customer",
	customAvatar: false,
};

function capture(body: unknown) {
	const seen: { url: string; init?: RequestInit }[] = [];
	globalThis.fetch = (async (url: string, init?: RequestInit) => {
		seen.push({ url, init });
		return Response.json(body);
	}) as unknown as typeof fetch;
	return seen;
}

describe("mobile sign-in calls", () => {
	test("each posts client mobile + deviceName and returns the token", async () => {
		const seen = capture({ token: "t".repeat(43), user });
		const cases = [
			[
				() => mobileExchange("code", "verifier", "Pixel"),
				"/api/auth/mobile/exchange",
				{ code: "code", verifier: "verifier", deviceName: "Pixel" },
			],
			[
				() => devLoginMobile("a@b.co", "A", "Pixel"),
				"/api/auth/dev-login",
				{ email: "a@b.co", name: "A", client: "mobile", deviceName: "Pixel" },
			],
			[
				() => passwordLoginMobile("t@b.co", "pw", "Pixel"),
				"/api/auth/password",
				{
					email: "t@b.co",
					password: "pw",
					client: "mobile",
					deviceName: "Pixel",
				},
			],
		] as const;
		for (const [call, url, body] of cases) {
			const out = await call();
			expect(out.token).toHaveLength(43);
			const last = seen.at(-1);
			expect(last?.url).toBe(url);
			expect(last?.init?.method).toBe("POST");
			expect(JSON.parse(String(last?.init?.body))).toEqual(body);
		}
	});
	test("a response without a token is rejected", async () => {
		capture({ user });
		await expect(devLoginMobile("a@b.co", "A", "x")).rejects.toThrow();
	});
	test("app config", async () => {
		capture({ minVersion: { customer: "1.2.0", team: "0.0.0" } });
		expect((await getAppConfig()).minVersion.customer).toBe("1.2.0");
	});
	test("app config with the customer download link", async () => {
		capture({
			minVersion: { customer: "1.2.0", team: "0.0.0" },
			download: { customer: "https://cdn.example/c.apk" },
		});
		expect((await getAppConfig()).download?.customer).toBe(
			"https://cdn.example/c.apk",
		);
	});
});

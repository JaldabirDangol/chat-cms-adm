import { describe, expect, test } from "bun:test";
import { backoffDelay, googleStartHref, safeRedirect, socketUrl } from "./urls";

describe("urls", () => {
	test("safeRedirect only allows relative paths", () => {
		expect(safeRedirect("/chat")).toBe("/chat");
		expect(safeRedirect("/about?x=1")).toBe("/about?x=1");
		expect(safeRedirect("//evil.com")).toBe("/chat");
		expect(safeRedirect("https://evil.com")).toBe("/chat");
		expect(safeRedirect("/\\evil.com")).toBe("/chat");
		expect(safeRedirect(undefined)).toBe("/chat");
	});

	test("google start href", () => {
		expect(googleStartHref()).toBe("/api/auth/google/start?redirect=%2Fchat");
		expect(googleStartHref("//x")).toBe(
			"/api/auth/google/start?redirect=%2Fchat",
		);
		expect(googleStartHref("/", "admin")).toBe(
			"/api/auth/google/start?app=admin&redirect=%2F",
		);
	});

	test("socket url follows the page protocol", () => {
		expect(socketUrl({ protocol: "http:", host: "localhost:3000" })).toBe(
			"ws://localhost:3000/api/ws",
		);
		expect(socketUrl({ protocol: "https:", host: "lqz.example" })).toBe(
			"wss://lqz.example/api/ws",
		);
	});

	test("backoff: 0.5 s start, doubles, 15 s cap, jitter in [50%, 100%]", () => {
		expect(backoffDelay(0, () => 1)).toBe(500);
		expect(backoffDelay(0, () => 0)).toBe(250);
		expect(backoffDelay(3, () => 1)).toBe(4000);
		expect(backoffDelay(20, () => 1)).toBe(15_000);
		expect(backoffDelay(20, () => 0)).toBe(7500);
	});
});

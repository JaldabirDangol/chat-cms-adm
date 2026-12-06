import { describe, expect, test } from "bun:test";
import { deviceName } from "./device";

describe("deviceName", () => {
	test("Android: brand + model, without repeating the brand", () => {
		expect(deviceName("android", { Brand: "OPPO", Model: "CPH2487" })).toBe(
			"OPPO CPH2487",
		);
		expect(deviceName("android", { Brand: "google", Model: "Pixel 8" })).toBe(
			"Google Pixel 8",
		);
		expect(
			deviceName("android", { Brand: "samsung", Model: "samsung SM-S911B" }),
		).toBe("samsung SM-S911B");
	});

	test("Android: control characters stripped, capped, never empty", () => {
		expect(deviceName("android", { Brand: "x\u0000", Model: "y\n" })).toBe(
			"X y",
		);
		expect(deviceName("android", {})).toBe("Android phone");
		expect(
			deviceName("android", { Brand: "b", Model: "m".repeat(300) }).length,
		).toBe(100);
	});

	test("iOS and others", () => {
		expect(deviceName("ios", { interfaceIdiom: "phone" })).toBe("iPhone");
		expect(deviceName("ios", { interfaceIdiom: "pad" })).toBe("iPad");
		expect(deviceName("web", {})).toBe("web");
	});
});

import { describe, expect, test } from "bun:test";
import { countryName, deviceName, share } from "./visitors";

describe("visitors helpers", () => {
	test("country names", () => {
		expect(countryName("NP", "en")).toBe("Nepal");
		expect(countryName(null, "en")).toBe("Unknown");
		expect(countryName("not a code", "en")).toBe("not a code");
	});

	test("device names", () => {
		expect(deviceName("mobile")).toBe("Phone");
		expect(deviceName("desktop")).toBe("Computer");
		expect(deviceName(null)).toBe("Unknown");
	});

	test("share", () => {
		expect(share(1, 3)).toBe("33%");
		expect(share(1, 1000)).toBe("<1%");
		expect(share(0, 10)).toBe("0%");
		expect(share(0, 0)).toBe("0%");
	});
});

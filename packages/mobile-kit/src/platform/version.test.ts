import { describe, expect, test } from "bun:test";
import { compareVersions, isUpdateRequired, parseVersion } from "./version";

describe("parseVersion", () => {
	test("x.y.z, optional v prefix and suffix", () => {
		expect(parseVersion("1.2.3")).toEqual([1, 2, 3]);
		expect(parseVersion("v10.0.12")).toEqual([10, 0, 12]);
		expect(parseVersion("1.2.3-beta.1")).toEqual([1, 2, 3]);
		expect(parseVersion(" 0.0.0 ")).toEqual([0, 0, 0]);
	});

	test("rejects anything else", () => {
		for (const v of ["", "1", "1.2", "1.2.3.4", "a.b.c", "1.-2.3", "latest"]) {
			expect(parseVersion(v)).toBeNull();
		}
	});
});

describe("compareVersions", () => {
	test("numeric, not lexical", () => {
		expect(compareVersions("1.10.0", "1.9.9")).toBeGreaterThan(0);
		expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
		expect(compareVersions("0.9.0", "1.0.0")).toBeLessThan(0);
		expect(compareVersions("2.0.0", "1.99.99")).toBeGreaterThan(0);
	});
});

describe("isUpdateRequired", () => {
	test("only when the app is older than a valid minimum", () => {
		expect(isUpdateRequired("1.0.0", "1.0.1")).toBe(true);
		expect(isUpdateRequired("1.0.0", "2.0.0")).toBe(true);
		expect(isUpdateRequired("1.0.0", "1.0.0")).toBe(false);
		expect(isUpdateRequired("1.2.0", "1.1.9")).toBe(false);
		expect(isUpdateRequired("1.0.0", "0.0.0")).toBe(false);
	});

	test("a missing or malformed value never blocks", () => {
		expect(isUpdateRequired("1.0.0", null)).toBe(false);
		expect(isUpdateRequired("1.0.0", undefined)).toBe(false);
		expect(isUpdateRequired("1.0.0", "soon")).toBe(false);
		expect(isUpdateRequired("dev", "9.0.0")).toBe(false);
	});
});

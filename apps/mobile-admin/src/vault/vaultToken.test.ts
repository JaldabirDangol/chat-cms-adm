import { describe, expect, test } from "bun:test";
import {
	clearVaultToken,
	digitsOnly,
	getVaultToken,
	newPinProblem,
	setVaultToken,
} from "./vaultToken";

describe("vault token", () => {
	test("kept until it expires or is cleared", () => {
		const at = Date.parse("2026-12-08T10:00:00Z");
		setVaultToken("t1", "2026-12-08T10:15:00Z");
		expect(getVaultToken(at)).toBe("t1");
		expect(getVaultToken(at + 15 * 60_000)).toBeNull();
		setVaultToken("t2", "2026-12-08T10:15:00Z");
		clearVaultToken();
		expect(getVaultToken(at)).toBeNull();
	});

	test("new PIN checks", () => {
		expect(newPinProblem("123", "123")).toBe("Use 4 to 12 digits.");
		expect(newPinProblem("1234", "1235")).toBe("The two PINs don’t match.");
		expect(newPinProblem("1234", "1234")).toBeNull();
	});

	test("digits only", () => {
		expect(digitsOnly("12 34")).toBe("1234");
		expect(digitsOnly("a1b2")).toBe("12");
		expect(digitsOnly("1234567890123456")).toBe("123456789012");
	});
});

import { describe, expect, test } from "bun:test";
import { ApiError } from "./client";
import {
	isVaultLocked,
	isVaultPin,
	isWrongVaultPin,
	vaultNoteSchema,
} from "./vault";

describe("vault", () => {
	test("PIN format: 4 to 12 digits", () => {
		expect(isVaultPin("1234")).toBe(true);
		expect(isVaultPin("123456789012")).toBe(true);
		expect(isVaultPin("123")).toBe(false);
		expect(isVaultPin("1234567890123")).toBe(false);
		expect(isVaultPin("12a4")).toBe(false);
		expect(isVaultPin(" 1234")).toBe(false);
		expect(isVaultPin("١٢٣٤")).toBe(false);
	});

	test("error codes", () => {
		expect(isVaultLocked(new ApiError(403, "vault_locked", "x"))).toBe(true);
		expect(isVaultLocked(new ApiError(403, "forbidden", "x"))).toBe(false);
		expect(isWrongVaultPin(new ApiError(403, "vault_pin", "x"))).toBe(true);
		expect(isWrongVaultPin(new Error("x"))).toBe(false);
	});

	test("note schema", () => {
		const note = {
			id: "n1",
			title: "Bank",
			body: "",
			createdAt: "2026-12-08T10:00:00Z",
			updatedAt: "2026-12-08T10:00:00Z",
			updatedBy: null,
		};
		expect(vaultNoteSchema.parse(note).title).toBe("Bank");
		expect(vaultNoteSchema.safeParse({ ...note, title: "" }).success).toBe(
			false,
		);
	});
});

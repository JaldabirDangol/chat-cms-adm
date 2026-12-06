import { describe, expect, test } from "bun:test";
import { retentionLabel } from "./retention";

describe("retentionLabel", () => {
	test("months and years", () => {
		expect(retentionLabel(3)).toBe("3 months");
		expect(retentionLabel(6)).toBe("6 months");
		expect(retentionLabel(12)).toBe("1 year");
		expect(retentionLabel(24)).toBe("2 years");
	});
});

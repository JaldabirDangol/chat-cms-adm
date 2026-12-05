import { describe, expect, test } from "bun:test";
import { fileName, fitImage, formatBytes, precheckFile } from "./attachments";

describe("attachments helpers", () => {
	test("formatBytes", () => {
		expect(formatBytes(12)).toBe("12 B");
		expect(formatBytes(850 * 1024)).toBe("850 KB");
		expect(formatBytes(2.44 * 1024 * 1024)).toBe("2.4 MB");
		expect(formatBytes(10 * 1024 * 1024)).toBe("10 MB");
	});

	test("precheckFile refuses empty and oversize files", () => {
		expect(precheckFile({ size: 0 })).toMatch(/empty/);
		expect(precheckFile({ size: 10 * 1024 * 1024 + 1 })).toMatch(/10 MB/);
		expect(precheckFile({ size: 10 * 1024 * 1024 })).toBeNull();
	});

	test("fileName falls back for pasted images", () => {
		expect(fileName({ name: "a.png", type: "image/png" })).toBe("a.png");
		expect(fileName({ name: "", type: "image/png" })).toBe("pasted.png");
		expect(fileName({ name: "", type: "" })).toBe("pasted.bin");
	});

	test("fitImage keeps the ratio inside the box", () => {
		expect(fitImage(4000, 3000)).toEqual({ width: 240, height: 180 });
		expect(fitImage(100, 50)).toEqual({ width: 100, height: 50 });
		expect(fitImage(null, 10)).toBeNull();
	});
});

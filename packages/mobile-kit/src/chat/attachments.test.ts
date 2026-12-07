import { describe, expect, test } from "bun:test";
import { fitImage, formatBytes, safeFileName } from "./attachments";

describe("attachment helpers", () => {
	test("formatBytes", () => {
		expect(formatBytes(12)).toBe("12 B");
		expect(formatBytes(182_000)).toBe("178 KB");
		expect(formatBytes(2.4 * 1024 * 1024)).toBe("2.4 MB");
		expect(formatBytes(25 * 1024 * 1024)).toBe("25 MB");
	});

	test("fitImage keeps the ratio inside the box", () => {
		expect(fitImage(1000, 500, 240)).toEqual({ width: 240, height: 120 });
		expect(fitImage(100, 50, 240)).toEqual({ width: 100, height: 50 });
		expect(fitImage(null, 50)).toBeNull();
	});

	test("safeFileName can't leave its folder and keeps the extension", () => {
		expect(safeFileName("Rules 2026.pdf")).toBe("Rules 2026.pdf");
		expect(safeFileName("../../etc/passwd")).toBe("_.._etc_passwd");
		expect(safeFileName("a/b\\c\n.txt")).toBe("a_b_c_.txt");
		expect(safeFileName("नियम.pdf")).toBe("नियम.pdf");
		expect(safeFileName("..")).toBe("file");
		const long = safeFileName(`${"x".repeat(200)}.docx`);
		expect(long).toHaveLength(80);
		expect(long.endsWith(".docx")).toBe(true);
	});
});

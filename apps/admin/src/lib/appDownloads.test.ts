import { describe, expect, test } from "bun:test";
import { APK_MIME, formatSize, toAppDownloads } from "./appDownloads";

describe("app downloads (inbox)", () => {
	test("agents get both apps; only real APKs on http(s)", () => {
		expect(
			toAppDownloads({
				customerApk: {
					url: "https://cdn.example/c.apk",
					mime: APK_MIME,
					size: 1048576,
				},
				customerVersion: " 1.0.0 ",
				teamApk: { url: "https://cdn.example/t.apk", mime: APK_MIME },
			}),
		).toEqual({
			customer: {
				url: "https://cdn.example/c.apk",
				version: "1.0.0",
				size: 1048576,
			},
			team: { url: "https://cdn.example/t.apk", version: null, size: null },
		});
		expect(
			toAppDownloads({
				customerApk: {
					url: "https://cdn.example/c.zip",
					mime: "application/zip",
				},
				teamApk: { url: "javascript:alert(1)", mime: APK_MIME },
			}),
		).toEqual({ customer: null, team: null });
		expect(toAppDownloads({})).toEqual({ customer: null, team: null });
	});

	test("sizes", () => {
		expect(formatSize(37.4 * 1048576)).toBe("37.4 MB");
	});
});

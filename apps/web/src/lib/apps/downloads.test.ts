import { describe, expect, test } from "bun:test";
import { APK_MIME, createDownloadsLoader, toAppDownloads } from "./downloads";
import { formatSize } from "./format";

const apk = (url: string, size = 50 * 1024 * 1024) => ({
	url,
	mime: APK_MIME,
	size,
});
const raw = {
	customerApk: apk("https://cdn.example/1/c.apk"),
	customerVersion: " 1.2.0 ",
	teamApk: apk("https://cdn.example/1/t.apk"),
	teamVersion: null,
};

describe("app downloads", () => {
	test("customer app only: the team app never reaches the website", () => {
		expect(toAppDownloads(raw)).toEqual({
			customer: {
				url: "https://cdn.example/1/c.apk",
				version: "1.2.0",
				size: 52428800,
			},
		});
	});

	test("only real APKs on http(s) links", () => {
		const bad = toAppDownloads({
			customerApk: {
				url: "https://cdn.example/x.zip",
				mime: "application/zip",
			},
			teamApk: { url: "javascript:alert(1)", mime: APK_MIME },
		});
		expect(bad).toEqual({ customer: null });
		expect(toAppDownloads({ customerApk: null })).toEqual({ customer: null });
	});

	test("sizes", () => {
		expect(formatSize(48.3 * 1024 * 1024)).toBe("48.3 MB");
		expect(formatSize(150 * 1024 * 1024)).toBe("150 MB");
	});

	test("loader: cache, last good on failure, none when not set up", async () => {
		let t = 0;
		let calls = 0;
		let fail = false;
		const fetchImpl = (async () => {
			calls++;
			if (fail) return new Response("no", { status: 404 });
			return Response.json({ data: raw });
		}) as unknown as typeof fetch;
		const cfg = () => ({ url: "http://m", site: "lqz", token: "t" });
		const load = createDownloadsLoader(
			cfg,
			fetchImpl,
			() => {},
			() => t,
		);
		expect((await load()).customer?.version).toBe("1.2.0");
		await load();
		expect(calls).toBe(1);
		t = 31_000;
		fail = true;
		expect((await load()).customer?.version).toBe("1.2.0");

		const fresh = createDownloadsLoader(cfg, fetchImpl, () => {});
		expect(await fresh()).toEqual({ customer: null });
		const off = createDownloadsLoader(
			() => null,
			fetchImpl,
			() => {},
		);
		expect(await off()).toEqual({ customer: null });
	});
});

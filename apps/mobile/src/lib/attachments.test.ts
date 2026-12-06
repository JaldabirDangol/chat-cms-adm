import { describe, expect, test } from "bun:test";
import type { Attachment } from "@lqz/chat-core/api/schemas";
import {
	addToTray,
	type DraftFile,
	photoPlan,
	precheckFile,
	resizeFor,
	traySummary,
	uploadName,
	uploadType,
} from "./attachments";

describe("precheckFile", () => {
	test("empty and too large are refused; unknown size passes", () => {
		expect(precheckFile(0)).toBe("This file is empty.");
		expect(precheckFile(10 * 1024 * 1024 + 1)).toBe(
			"Files can be up to 10 MB.",
		);
		expect(precheckFile(10 * 1024 * 1024)).toBeNull();
		expect(precheckFile(undefined)).toBeNull();
	});
});

describe("photo preparation", () => {
	test("resize only above the limit, longest side", () => {
		expect(resizeFor(2048, 1000)).toBeNull();
		expect(resizeFor(4000, 3000)).toEqual({ width: 2048 });
		expect(resizeFor(3000, 4000)).toEqual({ height: 2048 });
		expect(resizeFor(0, 0)).toBeNull();
	});

	test("plans per type", () => {
		expect(photoPlan("image/gif", 5000, 5000)).toEqual({ action: "keep" });
		expect(photoPlan("image/png", 800, 600)).toEqual({ action: "keep" });
		expect(photoPlan("image/png", 4000, 3000)).toEqual({
			action: "render",
			format: "png",
			resize: { width: 2048 },
		});
		expect(photoPlan("image/jpeg", 1200, 900)).toEqual({ action: "keep" });
		expect(photoPlan("image/webp", 900, 4000)).toEqual({
			action: "render",
			format: "jpeg",
			resize: { height: 2048 },
		});
		expect(photoPlan("image/heic", 800, 600)).toEqual({
			action: "render",
			format: "jpeg",
			resize: null,
		});
		expect(photoPlan(undefined, 800, 600).action).toBe("render");
	});

	test("names and types follow the uploaded format", () => {
		expect(uploadName("IMG_0001.HEIC", "jpeg")).toBe("IMG_0001.jpg");
		expect(uploadName("/a/b/shot.png", "png")).toBe("shot.png");
		expect(uploadName("report.pdf", null)).toBe("report.pdf");
		expect(uploadName(null, "jpeg")).toBe("photo.jpg");
		expect(uploadName("", null, "file")).toBe("file");
		expect(uploadType("image/heic", "jpeg")).toBe("image/jpeg");
		expect(uploadType("application/pdf", null)).toBe("application/pdf");
		expect(uploadType(undefined, null)).toBe("application/octet-stream");
	});
});

const att = (id: string): Attachment => ({
	id,
	kind: "image",
	name: `${id}.jpg`,
	contentType: "image/jpeg",
	size: 10,
	width: null,
	height: null,
	url: `/api/attachments/${id}`,
});

const draft = (key: string, p: Partial<DraftFile> = {}): DraftFile => ({
	key,
	name: key,
	size: 1,
	isImage: true,
	uri: `file:///${key}`,
	type: "image/jpeg",
	status: "uploading",
	progress: 0,
	attachment: null,
	error: null,
	...p,
});

describe("tray", () => {
	test("keeps at most the limit and says so", () => {
		const r = addToTray([draft("a")], [draft("b"), draft("c")], 2);
		expect(r.files.map((f) => f.key)).toEqual(["a", "b"]);
		expect(r.added.map((f) => f.key)).toEqual(["b"]);
		expect(r.notice).toBe("You can send up to 2 files at once.");
		expect(addToTray([], [draft("a")], 2).notice).toBeNull();
	});

	test("summary blocks while uploading or failed; ready attachments in order", () => {
		expect(traySummary([])).toEqual({
			blocked: false,
			ready: [],
			status: null,
		});
		expect(
			traySummary([draft("a"), draft("b", { status: "preparing" })]),
		).toEqual({ blocked: true, ready: [], status: "Uploading 2 files…" });
		const failed = traySummary([
			draft("a", { status: "ready", attachment: att("1") }),
			draft("b", { status: "error", error: "x" }),
		]);
		expect(failed.blocked).toBe(true);
		expect(failed.status).toContain("couldn’t be uploaded");
		expect(failed.ready.map((a) => a.id)).toEqual(["1"]);
		const done = traySummary([
			draft("a", { status: "ready", attachment: att("1") }),
			draft("b", { status: "ready", attachment: att("2") }),
		]);
		expect(done).toEqual({
			blocked: false,
			ready: [att("1"), att("2")],
			status: null,
		});
	});
});

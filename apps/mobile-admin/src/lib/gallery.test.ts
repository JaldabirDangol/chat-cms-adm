import { describe, expect, test } from "bun:test";
import {
	audienceLabel,
	moveId,
	nextUpload,
	type Upload,
	type UploadEvent,
	uploadStatus,
	uploadsReducer,
} from "./gallery";

const up = (key: string, p: Partial<Upload> = {}): Upload => ({
	key,
	categoryId: "cat",
	uri: `file:///${key}.jpg`,
	name: `${key}.jpg`,
	status: "waiting",
	progress: 0,
	error: null,
	final: false,
	...p,
});
const run = (list: readonly Upload[], ...events: UploadEvent[]) =>
	events.reduce(uploadsReducer, list);

test("moving a category one place keeps every id exactly once", () => {
	expect(moveId(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
	expect(moveId(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
	const ids = ["a", "b"];
	expect(moveId(ids, "a", -1)).toBe(ids);
	expect(moveId(ids, "b", 1)).toBe(ids);
	expect(moveId(ids, "x", 1)).toBe(ids);
});

describe("uploads", () => {
	test("one at a time, in the order picked", () => {
		let list = run([], { type: "added", uploads: [up("a"), up("b")] });
		expect(nextUpload(list)?.key).toBe("a");
		list = run(list, { type: "started", key: "a" });
		expect(nextUpload(list)).toBeNull();
		list = run(list, { type: "removed", key: "a" });
		expect(nextUpload(list)?.key).toBe("b");
	});

	test("a failure doesn't hold up the rest; retry queues it again", () => {
		let list = run(
			[up("a"), up("b")],
			{ type: "started", key: "a" },
			{ type: "progress", key: "a", progress: 1.4 },
			{ type: "failed", key: "a", error: "Nope" },
		);
		expect(list[0]).toMatchObject({ status: "error", progress: 1 });
		expect(nextUpload(list)?.key).toBe("b");
		expect(uploadStatus(list)).toBe("Uploading 1 photo… · 1 not uploaded");
		list = run(list, { type: "retry", key: "a" });
		expect(list[0]).toMatchObject({ status: "waiting", error: null });
	});

	test("retry ignores refused files and uploads that haven't failed", () => {
		const list = [
			up("a", { status: "error", error: "Too large", final: true }),
			up("b", { status: "uploading", progress: 0.5 }),
		];
		expect(
			run(list, { type: "retry", key: "a" }, { type: "retry", key: "b" }),
		).toEqual(list);
	});

	test("nothing left, nothing to say", () => {
		expect(uploadStatus([])).toBeNull();
		expect(nextUpload([])).toBeNull();
	});
});

test("audience label", () => {
	const viewer = {
		id: "1",
		name: "A",
		email: "a@example.com",
		avatarUrl: null,
	};
	expect(audienceLabel({ audience: "all" })).toBe("Everyone");
	expect(audienceLabel({ audience: "selected", viewers: [viewer] })).toBe(
		"1 customer",
	);
	expect(
		audienceLabel({ audience: "selected", viewers: [viewer, viewer] }),
	).toBe("2 customers");
});

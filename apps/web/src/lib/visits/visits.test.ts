import { describe, expect, test } from "bun:test";
import {
	createVisitReporter,
	loadVisitorId,
	VISITOR_KEY,
	type Visit,
	type VisitEnv,
} from "./visits";

const ID_A = "00000000-0000-4000-8000-00000000000a";
const ID_B = "00000000-0000-4000-8000-00000000000b";

function memoryStorage(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	return {
		data,
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, v),
	};
}

const blocked = () => {
	throw new Error("SecurityError");
};

describe("loadVisitorId", () => {
	test("creates an id once and keeps it", () => {
		const s = memoryStorage();
		expect(
			loadVisitorId(
				() => s,
				() => ID_A,
			),
		).toBe(ID_A);
		expect(s.data.get(VISITOR_KEY)).toBe(ID_A);
		expect(
			loadVisitorId(
				() => s,
				() => ID_B,
			),
		).toBe(ID_A);
	});
	test("replaces a broken saved value", () => {
		const s = memoryStorage({ [VISITOR_KEY]: "nope" });
		expect(
			loadVisitorId(
				() => s,
				() => ID_B,
			),
		).toBe(ID_B);
		expect(s.data.get(VISITOR_KEY)).toBe(ID_B);
	});
	test("works when storage is blocked or full", () => {
		expect(loadVisitorId(blocked, () => ID_A)).toBe(ID_A);
		const full = { getItem: () => null, setItem: blocked };
		expect(
			loadVisitorId(
				() => full,
				() => ID_A,
			),
		).toBe(ID_A);
	});
});

describe("createVisitReporter", () => {
	function setup(overrides: Partial<VisitEnv> = {}) {
		const sent: Visit[] = [];
		const ids = [ID_A, ID_B];
		const report = createVisitReporter({
			storage: () => memoryStorage(),
			timezone: () => "Asia/Kathmandu",
			referrer: () => "https://www.google.com/",
			newId: () => ids.shift() ?? "",
			send: async (v) => void sent.push(v),
			...overrides,
		});
		return { report, sent };
	}

	test("sends the referrer with the first page only", () => {
		const { report, sent } = setup();
		report("/");
		report("/about");
		expect(sent).toEqual([
			{
				visitorId: ID_A,
				path: "/",
				timezone: "Asia/Kathmandu",
				referrer: "https://www.google.com/",
			},
			{
				visitorId: ID_A,
				path: "/about",
				timezone: "Asia/Kathmandu",
				referrer: "",
			},
		]);
	});
	test("ignores repeats, counts coming back to a page", () => {
		const { report, sent } = setup();
		for (const p of ["/", "/", "/rules", "/rules", "/"]) report(p);
		expect(sent.map((v) => v.path)).toEqual(["/", "/rules", "/"]);
	});
	test("keeps one id for the page load when storage is blocked", () => {
		const { report, sent } = setup({ storage: blocked });
		report("/");
		report("/about");
		expect(sent.map((v) => v.visitorId)).toEqual([ID_A, ID_A]);
	});
	test("failures never reach the page", async () => {
		const rejected = setup({ send: () => Promise.reject(new Error("down")) });
		expect(() => rejected.report("/")).not.toThrow();
		const thrown = setup({ newId: blocked });
		expect(() => thrown.report("/")).not.toThrow();
		await Promise.resolve();
	});
});

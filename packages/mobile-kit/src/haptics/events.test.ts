import { describe, expect, test } from "bun:test";
import { createHaptics, HAPTICS, type Haptic } from "./events";

describe("haptics", () => {
	test("the plan's mapping (§8.3)", () => {
		expect(HAPTICS.send).toEqual({ kind: "impact", style: "light" });
		expect(HAPTICS.sendFailed).toEqual({ kind: "notification", type: "error" });
		expect(HAPTICS.select).toEqual({ kind: "selection" });
		expect(HAPTICS.lift).toEqual({ kind: "impact", style: "medium" });
		expect(HAPTICS.success).toEqual({ kind: "notification", type: "success" });
	});

	test("plays through the driver", () => {
		const played: Haptic[] = [];
		const h = createHaptics((x) => {
			played.push(x);
		});
		h.play("send");
		h.play("select");
		expect(played).toEqual([HAPTICS.send, HAPTICS.select]);
	});

	test("respects the enabled switch on every call", () => {
		let on = false;
		const played: Haptic[] = [];
		const h = createHaptics(
			(x) => {
				played.push(x);
			},
			() => on,
		);
		h.play("send");
		on = true;
		h.play("send");
		expect(played).toHaveLength(1);
	});

	test("never throws, sync or async", async () => {
		const sync = createHaptics(() => {
			throw new Error("no motor");
		});
		expect(() => sync.play("send")).not.toThrow();
		const rejected = createHaptics(() => Promise.reject(new Error("no motor")));
		expect(() => rejected.play("send")).not.toThrow();
		await new Promise((r) => setTimeout(r, 0)); // no unhandled rejection
	});
});

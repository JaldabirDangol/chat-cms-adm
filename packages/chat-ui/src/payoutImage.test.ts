import { expect, test } from "bun:test";
import { fitWithin } from "./payoutImage";

test("fitWithin shrinks the long side and keeps the ratio", () => {
	expect(fitWithin(2560, 1280)).toEqual({ width: 1280, height: 640 });
	expect(fitWithin(1000, 3000)).toEqual({ width: 427, height: 1280 });
});
test("fitWithin never enlarges", () => {
	expect(fitWithin(300, 200)).toEqual({ width: 300, height: 200 });
});

import { describe, expect, test } from "bun:test";
import { color } from "@lqz/design-tokens";
import { FONT_FACES, fontFace, MIN_TOUCH, text, withAlpha } from "./tokens";

describe("theme", () => {
	test("colors are the shared tokens, not copies", () => {
		expect(text.body.color).toBe(color.ink);
		expect(text.label.color).toBe(color.ink2);
	});

	test("every text role uses a loaded face", () => {
		for (const style of Object.values(text)) {
			expect(FONT_FACES).toContain(style.fontFamily);
			expect(style.lineHeight).toBeGreaterThanOrEqual(style.fontSize);
		}
	});

	test("fontFace picks the exact weight or the nearest loaded one", () => {
		expect(fontFace("display", 800)).toBe("BricolageGrotesque-ExtraBold");
		expect(fontFace("display", 700)).toBe("BricolageGrotesque-Bold");
		expect(fontFace("display", 400)).toBe("BricolageGrotesque-Bold");
		expect(fontFace("sans", 400)).toBe("Inter-Regular");
		expect(fontFace("sans", 700)).toBe("Inter-SemiBold");
		// A tie goes to the heavier face (500 is 100 from both 400 and 600 … but 500 exists).
		expect(fontFace("sans", 500)).toBe("Inter-Medium");
	});

	test("labels match the web (.label: 12px, 0.12em tracking, uppercase)", () => {
		expect(text.label.fontSize).toBe(12);
		expect(text.label.letterSpacing).toBeCloseTo(12 * 0.12);
		expect(text.label.textTransform).toBe("uppercase");
	});

	test("hit targets are at least 44", () => {
		expect(MIN_TOUCH).toBeGreaterThanOrEqual(44);
	});

	test("withAlpha tints a token color", () => {
		expect(withAlpha(color.error, 0.1)).toBe("rgba(255, 107, 125, 0.1)");
		expect(withAlpha("#000000", 2)).toBe("rgba(0, 0, 0, 1)");
		expect(() => withAlpha("red", 0.5)).toThrow();
	});
});

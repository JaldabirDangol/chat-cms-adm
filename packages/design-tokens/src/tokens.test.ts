import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { color, easing, font, radius } from "./index";

/** The website's token file: the source the app tokens must match. */
const css = readFileSync(
	fileURLToPath(new URL("../../chat-ui/src/theme.css", import.meta.url)),
	"utf8",
);

/** `--name: value;` pairs from the `@theme { … }` block (values may span lines). */
function themeVars(source: string): Map<string, string> {
	const start = source.indexOf("@theme {");
	const block = source.slice(start, source.indexOf("\n}", start));
	const vars = new Map<string, string>();
	for (const m of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
		const [, name, value] = m;
		if (name && value) vars.set(name, value.replace(/\s+/g, " ").trim());
	}
	return vars;
}

/** Any of #rgb/#rrggbb, rgb(r g b / a), rgba(r, g, b, a) → [r, g, b, a]. */
function rgba(value: string): number[] {
	const hex = value.match(/^#([0-9a-f]{6})$/i)?.[1];
	if (hex) {
		return [0, 2, 4]
			.map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
			.concat(1);
	}
	const parts = value.match(/[\d.]+/g)?.map(Number) ?? [];
	return parts.length === 3 ? [...parts, 1] : parts;
}

/** `bg-2` → `bg2`, `line-strong` → `lineStrong`, `accent-2` → `accent2`. */
const camel = (name: string) =>
	name.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

const vars = themeVars(css);

describe("design tokens match theme.css", () => {
	test("the theme block was found", () => {
		expect(vars.size).toBeGreaterThan(20);
	});

	test("every web color exists here with the same value, and nothing extra", () => {
		const web = [...vars].filter(([name]) => name.startsWith("color-"));
		expect(web.length).toBeGreaterThan(0);
		for (const [name, value] of web) {
			const key = camel(name.slice("color-".length)) as keyof typeof color;
			expect({ key, value: color[key] && rgba(color[key]) }).toEqual({
				key,
				value: rgba(value),
			});
		}
		expect(Object.keys(color).length).toBe(web.length);
	});

	test("radii are the web's rem values in px", () => {
		for (const [name, value] of vars) {
			if (!name.startsWith("radius-")) continue;
			const key = name.slice("radius-".length) as keyof typeof radius;
			expect({ key, px: radius[key] as number }).toEqual({
				key,
				px: Number.parseFloat(value) * 16,
			});
		}
	});

	test("easing curves are the same", () => {
		for (const [name, value] of vars) {
			if (!name.startsWith("ease-")) continue;
			const key = camel(name.slice("ease-".length)) as keyof typeof easing;
			expect({ key, points: easing[key] }).toEqual({
				key,
				points: (value.match(/[\d.]+/g) ?? []).map(Number) as never,
			});
		}
	});

	test("font families are the web's (without the 'Variable' suffix)", () => {
		for (const key of ["display", "sans", "mono"] as const) {
			const first = vars.get(`font-${key}`)?.match(/"([^"]+)"/)?.[1] ?? "";
			expect(first.replace(/ Variable$/, "")).toBe(font[key]);
		}
	});
});

describe("helpers", () => {
	test("rgba parses each color syntax the same way", () => {
		expect(rgba("#f5c23a")).toEqual([245, 194, 58, 1]);
		expect(rgba("rgb(214 190 255 / 0.11)")).toEqual([214, 190, 255, 0.11]);
		expect(rgba("rgba(214, 190, 255, 0.11)")).toEqual([214, 190, 255, 0.11]);
	});
});

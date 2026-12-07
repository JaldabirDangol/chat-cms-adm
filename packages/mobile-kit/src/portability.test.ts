import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Guards for the kit (docs/phases/09-mobile-plan.md §3–4):
 * 1. React Native only: no DOM globals and no web packages (chat-ui, react-dom).
 * 2. The pure modules stay free of React Native, so their logic is tested with bun.
 */
const root = fileURLToPath(new URL(".", import.meta.url));

const PURE = [
	"theme/tokens.ts",
	"motion/presets.ts",
	"haptics/events.ts",
	"alerts/decide.ts",
	"platform/nativePlatform.ts",
	"platform/version.ts",
	"chat/rows.ts",
	"chat/composerState.ts",
	"chat/attachments.ts",
	"dev/sampleThread.ts",
];

const DOM_GLOBALS =
	/\b(window|document|navigator|localStorage|sessionStorage|Notification|AudioContext|XMLHttpRequest|location)\s*[.([]/;
const WEB_IMPORTS = /from\s+"(@lqz\/chat-ui[^"]*|react-dom[^"]*)"/;
const NATIVE_IMPORTS =
	/from\s+"(react-native[^"]*|expo-[^"]*|@expo[^"]*|@react-native[^"]*|@legendapp[^"]*|react)"/;

function sources(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return sources(path);
		return /\.tsx?$/.test(name) && !name.includes(".test.") ? [path] : [];
	});
}

function code(source: string): string {
	return source
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const files = sources(root).map((p) => relative(root, p).replaceAll("\\", "/"));
const read = (f: string) => code(readFileSync(join(root, f), "utf8"));

describe("mobile-kit portability", () => {
	test("finds the modules", () => {
		for (const f of PURE) expect(files).toContain(f);
		expect(files).toContain("chat/ChatThread.tsx");
	});

	for (const file of files) {
		test(`${file}: no DOM globals or web packages`, () => {
			const hits = read(file)
				.split("\n")
				.filter((l) => DOM_GLOBALS.test(l) || WEB_IMPORTS.test(l));
			expect(hits).toEqual([]);
		});
	}

	for (const file of PURE) {
		test(`${file}: pure (no React / React Native imports)`, () => {
			const hits = read(file)
				.split("\n")
				.filter((l) => NATIVE_IMPORTS.test(l));
			expect(hits).toEqual([]);
		});
	}
});

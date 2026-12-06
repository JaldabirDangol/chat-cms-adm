import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Guard for the mobile apps (docs/phases/09-mobile-plan.md §4): chat-core modules run in
 * React Native too, which has no DOM. Browser-only globals may appear only in
 * platform.ts (browser defaults behind an interface) and in the web-only modules below,
 * which the apps don't import (they have their own sound, notifications, read receipts).
 */
const WEB_ONLY = new Set([
	"platform.ts",
	"chat/useNotifications.ts",
	"chat/useSound.ts",
	"chat/sound.ts",
	"chat/useMarkRead.ts",
]);

const BROWSER_GLOBALS =
	/\b(window|document|navigator|localStorage|sessionStorage|Notification|AudioContext|webkitAudioContext|DOMException|location)\s*[.([]|\bnew\s+(Notification|AudioContext|DOMException)\b/;

const root = fileURLToPath(new URL(".", import.meta.url));

function sources(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return sources(path);
		return name.endsWith(".ts") && !name.endsWith(".test.ts") ? [path] : [];
	});
}

/** Drop comments so prose like "the browser's window" doesn't count. */
function code(source: string): string {
	return source
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("chat-core portability", () => {
	const files = sources(root).map((p) =>
		relative(root, p).replaceAll("\\", "/"),
	);

	test("finds the modules", () => {
		expect(files).toContain("realtime.ts");
		expect(files).toContain("chat/outboxStore.ts");
	});

	test("web-only modules still exist (update the list when moving them)", () => {
		for (const f of WEB_ONLY) expect(files).toContain(f);
	});

	for (const file of files.filter((f) => !WEB_ONLY.has(f))) {
		test(`${file} uses no browser-only globals`, () => {
			const hits = code(readFileSync(join(root, file), "utf8"))
				.split("\n")
				.map((line, i) => ({ line: i + 1, text: line.trim() }))
				.filter(({ text }) => BROWSER_GLOBALS.test(text));
			expect(hits).toEqual([]);
		});
	}
});

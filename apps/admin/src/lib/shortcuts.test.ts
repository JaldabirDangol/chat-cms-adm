import { describe, expect, test } from "bun:test";
import { adjacentId, isEditableTarget, shortcutFor } from "./shortcuts";

const body = { tagName: "BODY", closest: () => null };
const textarea = { tagName: "TEXTAREA", closest: () => null };
const input = (type: string) => ({
	tagName: "INPUT",
	type,
	closest: () => null,
});
const button = { tagName: "BUTTON", closest: () => null };
const inMenu = { tagName: "BUTTON", closest: () => ({}) };

describe("shortcutFor", () => {
	test("maps keys outside fields", () => {
		expect(shortcutFor({ key: "j", target: body })).toBe("next");
		expect(shortcutFor({ key: "k", target: body })).toBe("prev");
		// Conversations are no longer closed from the inbox: "e" does nothing.
		expect(shortcutFor({ key: "e", target: body })).toBeNull();
		expect(shortcutFor({ key: "a", target: body })).toBe("assignToMe");
		expect(shortcutFor({ key: "Enter", target: body })).toBe("focusComposer");
		expect(shortcutFor({ key: "Escape", target: body })).toBe("back");
		expect(shortcutFor({ key: "x", target: body })).toBe(null);
	});

	test("ignored while typing, with modifiers, in menus, or when handled", () => {
		expect(shortcutFor({ key: "j", target: textarea })).toBe(null);
		expect(shortcutFor({ key: "a", target: input("search") })).toBe(null);
		expect(shortcutFor({ key: "Escape", target: textarea })).toBe(null);
		expect(shortcutFor({ key: "j", target: body, ctrlKey: true })).toBe(null);
		expect(shortcutFor({ key: "e", target: body, metaKey: true })).toBe(null);
		expect(shortcutFor({ key: "j", target: inMenu })).toBe(null);
		expect(shortcutFor({ key: "Escape", target: inMenu })).toBe(null);
		expect(
			shortcutFor({ key: "j", target: body, defaultPrevented: true }),
		).toBe(null);
		expect(shortcutFor({ key: "j", target: body, isComposing: true })).toBe(
			null,
		);
	});

	test("Enter on buttons keeps its normal meaning", () => {
		expect(shortcutFor({ key: "Enter", target: button })).toBe(null);
		expect(shortcutFor({ key: "j", target: button })).toBe("next");
	});

	test("editable detection", () => {
		expect(isEditableTarget(input("checkbox"))).toBe(false);
		expect(isEditableTarget(input("text"))).toBe(true);
		expect(isEditableTarget({ tagName: "DIV", isContentEditable: true })).toBe(
			true,
		);
		expect(isEditableTarget(null)).toBe(false);
	});
});

describe("adjacentId", () => {
	const ids = ["a", "b", "c"];
	test("moves and clamps", () => {
		expect(adjacentId(ids, "a", 1)).toBe("b");
		expect(adjacentId(ids, "b", -1)).toBe("a");
		expect(adjacentId(ids, "c", 1)).toBe(null);
		expect(adjacentId(ids, "a", -1)).toBe(null);
	});
	test("nothing open or not in view → first; empty → null", () => {
		expect(adjacentId(ids, null, 1)).toBe("a");
		expect(adjacentId(ids, "zzz", -1)).toBe("a");
		expect(adjacentId([], "a", 1)).toBe(null);
	});
});

/**
 * Inbox keyboard shortcuts (docs/design/UI_SPECS.md): j/k next/previous
 * conversation, Enter focus the composer, e close/reopen, a assign to me,
 * Esc back (mobile). Never while typing in a field or with modifiers.
 */
export type ShortcutAction =
	| "next"
	| "prev"
	| "focusComposer"
	| "toggleStatus"
	| "assignToMe"
	| "back";

type KeyLike = {
	key: string;
	metaKey?: boolean;
	ctrlKey?: boolean;
	altKey?: boolean;
	defaultPrevented?: boolean;
	isComposing?: boolean;
	target: unknown;
};

type ElementLike = {
	tagName?: string;
	isContentEditable?: boolean;
	type?: string;
	closest?: (selector: string) => unknown;
};

const TEXT_INPUT_TYPES = new Set([
	"text",
	"search",
	"email",
	"url",
	"tel",
	"password",
	"number",
	"",
]);

/** Fields where letters are text, not commands. */
export function isEditableTarget(target: unknown): boolean {
	if (!target || typeof target !== "object") return false;
	const el = target as ElementLike;
	if (el.isContentEditable) return true;
	const tag = el.tagName?.toUpperCase();
	if (tag === "TEXTAREA" || tag === "SELECT") return true;
	if (tag === "INPUT")
		return TEXT_INPUT_TYPES.has((el.type ?? "").toLowerCase());
	return false;
}

/** Inside an open menu/dialog the keys belong to it. */
function inPopup(target: unknown): boolean {
	const el = target as ElementLike | null;
	return Boolean(
		el?.closest?.('[role="dialog"],[role="menu"],[role="listbox"]'),
	);
}

export function shortcutFor(e: KeyLike): ShortcutAction | null {
	if (e.defaultPrevented || e.isComposing) return null;
	if (e.metaKey || e.ctrlKey || e.altKey) return null;
	if (e.key === "Escape") {
		return isEditableTarget(e.target) || inPopup(e.target) ? null : "back";
	}
	if (isEditableTarget(e.target) || inPopup(e.target)) return null;
	switch (e.key) {
		case "j":
			return "next";
		case "k":
			return "prev";
		case "Enter": {
			// Enter on a button/link activates it; only plain focus moves to the composer.
			const tag = (e.target as ElementLike | null)?.tagName?.toUpperCase();
			return tag === "BUTTON" || tag === "A" ? null : "focusComposer";
		}
		case "e":
			return "toggleStatus";
		case "a":
			return "assignToMe";
		default:
			return null;
	}
}

/** Id `step` rows away from `current` in the visible list (clamped); first row if none open. */
export function adjacentId(
	ids: readonly string[],
	current: string | null,
	step: 1 | -1,
): string | null {
	if (ids.length === 0) return null;
	const i = current ? ids.indexOf(current) : -1;
	if (i < 0) return ids[0] ?? null;
	const next = Math.min(ids.length - 1, Math.max(0, i + step));
	return next === i ? null : (ids[next] ?? null);
}

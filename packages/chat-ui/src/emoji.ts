/**
 * Curated emoji for the composer picker. Emoji are plain text in the message
 * body (docs/api/agent-v1.md) — no library, no images.
 */
export type EmojiCategory = { id: string; label: string; emoji: string[] };

// biome-ignore format: keep the emoji grid compact
export const EMOJI_CATEGORIES: readonly EmojiCategory[] = [
	{
		id: "smileys",
		label: "Smileys",
		emoji: [
			"😀", "😄", "😁", "😆", "😅", "😂", "🙂", "😉",
			"😊", "😍", "🥰", "😘", "😎", "🤩", "🥳", "🤔",
			"🤗", "😏", "😌", "😴", "😮", "😢", "😭", "😤",
			"😡", "😱", "🙄", "😬", "🥲", "😇", "🤯", "🫡",
		],
	},
	{
		id: "gestures",
		label: "Gestures",
		emoji: [
			"👍", "👎", "👌", "✌️", "🤞", "🤙", "👋", "🙏",
			"👏", "🙌", "💪", "🫶", "👀", "🤝", "☝️", "👉",
		],
	},
	{
		id: "hearts",
		label: "Hearts",
		emoji: [
			"❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍",
			"💖", "💯", "✨", "🔥", "⭐", "🌟", "💥", "🎉",
		],
	},
	{
		id: "gaming",
		label: "Gaming",
		emoji: [
			"🎮", "🕹️", "👾", "🏆", "🥇", "🎯", "⚔️", "🛡️",
			"👑", "💎", "🪙", "💰", "💳", "🎁", "🚀", "⚡",
		],
	},
	{
		id: "symbols",
		label: "Symbols",
		emoji: [
			"✅", "❌", "⚠️", "❓", "❗", "⏳", "⏰", "📌",
			"📎", "📷", "📱", "💬", "🔒", "🔑", "🆗", "🆕",
		],
	},
];

export const RECENT_EMOJI_KEY = "lqz.emoji.recent.v1";
export const MAX_RECENT_EMOJI = 16;

/**
 * Insert `text` at the selection [start, end) of `value` (replacing any
 * selected text). Returns the new value and the caret position after it.
 * Out-of-range or reversed selections are clamped/normalised.
 */
export function insertAtCursor(
	value: string,
	start: number | null | undefined,
	end: number | null | undefined,
	text: string,
): { value: string; cursor: number } {
	const len = value.length;
	const clamp = (n: number | null | undefined, fallback: number) =>
		n === null || n === undefined || Number.isNaN(n)
			? fallback
			: Math.min(Math.max(0, n), len);
	let a = clamp(start, len);
	let b = clamp(end, a);
	if (a > b) [a, b] = [b, a];
	return {
		value: value.slice(0, a) + text + value.slice(b),
		cursor: a + text.length,
	};
}

/** Most recent first, unique, capped. */
export function pushRecent(
	recent: readonly string[],
	emoji: string,
	max = MAX_RECENT_EMOJI,
): string[] {
	return [emoji, ...recent.filter((e) => e !== emoji)].slice(0, max);
}

/** Parse stored recents; anything malformed becomes an empty list. */
export function parseRecent(raw: string | null): string[] {
	if (!raw) return [];
	try {
		const json: unknown = JSON.parse(raw);
		if (!Array.isArray(json)) return [];
		return json
			.filter((e): e is string => typeof e === "string" && e.length <= 16)
			.slice(0, MAX_RECENT_EMOJI);
	} catch {
		return [];
	}
}

/** Next index in a grid for arrow/Home/End keys; null for other keys. */
export function gridMove(
	key: string,
	index: number,
	count: number,
	columns: number,
): number | null {
	if (count === 0) return null;
	switch (key) {
		case "ArrowRight":
			return Math.min(count - 1, index + 1);
		case "ArrowLeft":
			return Math.max(0, index - 1);
		case "ArrowDown":
			return index + columns < count ? index + columns : index;
		case "ArrowUp":
			return index - columns >= 0 ? index - columns : index;
		case "Home":
			return 0;
		case "End":
			return count - 1;
		default:
			return null;
	}
}

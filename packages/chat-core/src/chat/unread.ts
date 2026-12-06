import type { Message } from "../api/schemas";

export const CHAT_TITLE = "Chat — Lucy Queen Zone";
export const PREVIEW_LENGTH = 120;

/** Messages that should count as unread / notify: from the other side, while the user is away (tab hidden or window unfocused). */
export function notifiable(
	fresh: readonly Message[],
	myId: string,
	hidden: boolean,
): Message[] {
	if (!hidden) return [];
	return fresh.filter((m) => m.sender.id !== myId);
}

export function nextUnreadCount(
	count: number,
	fresh: readonly Message[],
	myId: string,
	hidden: boolean,
): number {
	return count + notifiable(fresh, myId, hidden).length;
}

/** "(2) Chat — Lucy Queen Zone"; plain title when nothing is unread. */
export function titleWithUnread(count: number, base = CHAT_TITLE): string {
	return count > 0 ? `(${count > 99 ? "99+" : count}) ${base}` : base;
}

/**
 * Text for a one-line preview (inbox list, notifications): the body, or a
 * description of the attachments when there is no text.
 */
export function messageSummary(
	m: Pick<Message, "body" | "attachments">,
): string {
	if (m.body.trim()) return m.body;
	const files = m.attachments ?? [];
	if (files.length === 0) return "";
	const images = files.filter((a) => a.kind === "image").length;
	if (images === files.length) {
		return images === 1 ? "Sent a photo" : `Sent ${images} photos`;
	}
	if (files.length === 1) return `Sent a file: ${files[0]?.name ?? "file"}`;
	return `Sent ${files.length} files`;
}

/** Single-line preview, truncated to `max` characters with an ellipsis. */
export function previewText(body: string, max = PREVIEW_LENGTH): string {
	const flat = body.replace(/\s+/g, " ").trim();
	if (flat.length <= max) return flat;
	return `${flat.slice(0, max - 1).trimEnd()}…`;
}

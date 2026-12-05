import { describe, expect, test } from "bun:test";
import { AGENT, ME, msg } from "./fixtures";
import {
	CHAT_TITLE,
	nextUnreadCount,
	notifiable,
	previewText,
	titleWithUnread,
} from "./unread";

const fromAgent = msg("a", "2026-12-05T10:00:00Z", { from: AGENT });
const fromMe = msg("b", "2026-12-05T10:00:01Z", { from: ME });

describe("unread", () => {
	test("only other-side messages while hidden count", () => {
		expect(notifiable([fromAgent, fromMe], ME, true)).toEqual([fromAgent]);
		expect(notifiable([fromAgent], ME, false)).toEqual([]);
		expect(nextUnreadCount(2, [fromAgent, fromMe], ME, true)).toBe(3);
		expect(nextUnreadCount(2, [fromAgent], ME, false)).toBe(2);
	});

	test("title", () => {
		expect(titleWithUnread(0)).toBe(CHAT_TITLE);
		expect(titleWithUnread(2)).toBe("(2) Chat — Lucy Queen Zone");
		expect(titleWithUnread(150)).toBe("(99+) Chat — Lucy Queen Zone");
	});

	test("preview truncates to 120 chars on one line", () => {
		expect(previewText("hi\n\nthere")).toBe("hi there");
		const long = previewText("x".repeat(300));
		expect(long.length).toBe(120);
		expect(long.endsWith("…")).toBe(true);
		expect(previewText("y".repeat(120))).toBe("y".repeat(120));
	});
});

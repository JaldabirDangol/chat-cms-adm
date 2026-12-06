import { describe, expect, test } from "bun:test";
import { MAX_MESSAGE_LENGTH } from "@lqz/chat-core/api/schemas";
import { COUNTER_FROM, composerState } from "./composerState";

describe("composerState", () => {
	test("empty or whitespace can't be sent", () => {
		expect(composerState("").canSend).toBe(false);
		expect(composerState("  \n ").canSend).toBe(false);
		expect(composerState("hi").canSend).toBe(true);
	});

	test("files alone can be sent; blocked (uploading) can't", () => {
		expect(composerState("", { attachments: 1 }).canSend).toBe(true);
		expect(composerState("hi", { blocked: true }).canSend).toBe(false);
	});

	test("counter near the limit, over the limit blocks", () => {
		expect(composerState("a".repeat(COUNTER_FROM - 1)).counter).toBeNull();
		expect(composerState("a".repeat(COUNTER_FROM)).counter).toBe(
			`${COUNTER_FROM.toLocaleString("en-US")} / ${MAX_MESSAGE_LENGTH.toLocaleString("en-US")}`,
		);
		const over = composerState("a".repeat(MAX_MESSAGE_LENGTH + 1));
		expect(over.over).toBe(true);
		expect(over.canSend).toBe(false);
	});
});

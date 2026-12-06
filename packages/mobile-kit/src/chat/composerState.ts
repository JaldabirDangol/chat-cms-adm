import { MAX_MESSAGE_LENGTH } from "@lqz/chat-core/api/schemas";

/** Show the counter once the draft is this close to the limit (same as web). */
export const COUNTER_FROM = MAX_MESSAGE_LENGTH - 400;

export type ComposerState = {
	/** The send button is enabled. */
	canSend: boolean;
	over: boolean;
	/** "3,712 / 4,000", or null while far from the limit. */
	counter: string | null;
};

/** What the composer shows for a draft (pure, so web and app rules stay testable). */
export function composerState(
	text: string,
	opts: { attachments?: number; blocked?: boolean } = {},
): ComposerState {
	const length = text.length;
	const over = length > MAX_MESSAGE_LENGTH;
	const empty = text.trim().length === 0 && (opts.attachments ?? 0) === 0;
	return {
		canSend: !empty && !over && !opts.blocked,
		over,
		counter:
			length >= COUNTER_FROM
				? `${length.toLocaleString("en-US")} / ${MAX_MESSAGE_LENGTH.toLocaleString("en-US")}`
				: null,
	};
}

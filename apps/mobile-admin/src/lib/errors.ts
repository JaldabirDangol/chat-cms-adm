import { isApiError } from "@lqz/chat-core/api/client";

/** What to show when a request failed: the API's own message, or that it didn't answer. */
export function errorText(e: unknown): string {
	return isApiError(e) && !e.isUnavailable
		? e.message
		: "Couldn’t reach the server. Try again.";
}

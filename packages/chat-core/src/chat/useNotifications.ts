import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Message } from "../api/schemas";
import {
	CHAT_TITLE,
	messageSummary,
	previewText,
	titleWithUnread,
} from "./unread";

export type PermissionState = NotificationPermission | "unsupported";

function readPermission(): PermissionState {
	if (typeof window === "undefined" || !("Notification" in window)) {
		return "unsupported";
	}
	return Notification.permission;
}

type Options = {
	/** Tab title without the count. */
	baseTitle?: string;
	/**
	 * Count to show in the title instead of the hidden-tab arrivals (the agent
	 * inbox shows its server-side unread conversations, visible or not).
	 */
	count?: number;
	/** Notification title when the sender has no name. */
	fallbackTitle?: string;
	/** Always use this title instead of the sender's name (customers see the business). */
	senderTitle?: string;
	icon?: string;
};

/**
 * Unread count in the tab title while the tab is hidden, plus system
 * notifications when the user has granted permission. Permission is only ever
 * requested from `request()` (an explicit user action), never on load.
 */
export function useNotifications(
	conversationId: string | undefined,
	{
		baseTitle = CHAT_TITLE,
		count,
		fallbackTitle = "Lucy Queen Zone",
		senderTitle,
		icon = "/favicon.svg",
	}: Options = {},
) {
	const [unread, setUnread] = useState(0);
	const [permission, setPermission] = useState<PermissionState>("unsupported");
	const visible = useSyncExternalStore(
		subscribeVisibility,
		() => document.visibilityState === "visible",
		() => true,
	);

	useEffect(() => setPermission(readPermission()), []);

	useEffect(() => {
		if (visible) setUnread(0);
	}, [visible]);

	const shown = count ?? unread;
	useEffect(() => {
		const previous = document.title;
		document.title = titleWithUnread(shown, baseTitle);
		return () => {
			document.title = previous.replace(/^\(\d+\+?\) /, "");
		};
	}, [shown, baseTitle]);

	/** Call with messages from the other side that arrived while hidden. */
	const notify = useCallback(
		(messages: readonly Message[], onClick?: () => void) => {
			if (messages.length === 0) return;
			setUnread((n) => n + messages.length);
			if (readPermission() !== "granted") return;
			const last = messages[messages.length - 1];
			if (!last) return;
			try {
				const n = new Notification(
					senderTitle || last.sender.name || fallbackTitle,
					{
						body: previewText(messageSummary(last)),
						tag: conversationId ?? last.conversationId ?? "lqz-chat",
						icon,
					},
				);
				n.onclick = () => {
					window.focus();
					onClick?.();
					n.close();
				};
			} catch {
				// Some mobile browsers only allow notifications from a service worker.
			}
		},
		[conversationId, fallbackTitle, senderTitle, icon],
	);

	const request = useCallback(async () => {
		if (readPermission() === "unsupported") return;
		try {
			setPermission(await Notification.requestPermission());
		} catch {
			setPermission(readPermission());
		}
	}, []);

	return { unread, permission, request, notify };
}

function subscribeVisibility(fn: () => void) {
	document.addEventListener("visibilitychange", fn);
	return () => document.removeEventListener("visibilitychange", fn);
}

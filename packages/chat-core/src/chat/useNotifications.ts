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

/**
 * One system notification for `message` (needs granted permission; returns
 * false otherwise). `tag` collapses repeats for the same conversation.
 */
export function showMessageNotification(
	message: Message,
	{
		title,
		icon = "/brand/apple-touch-icon.png",
		onClick,
	}: { title: string; icon?: string; onClick?: () => void },
): boolean {
	if (readPermission() !== "granted") return false;
	try {
		const n = new Notification(title, {
			body: previewText(messageSummary(message)),
			tag: message.conversationId || "lqz-chat",
			icon,
		});
		n.onclick = () => {
			window.focus();
			onClick?.();
			n.close();
		};
		return true;
	} catch {
		// Some mobile browsers only allow notifications from a service worker.
		return false;
	}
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
		icon = "/brand/apple-touch-icon.png",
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

	// Arrivals while the window was unfocused count too; looking again clears them.
	useEffect(() => {
		const onFocus = () => setUnread(0);
		window.addEventListener("focus", onFocus);
		return () => window.removeEventListener("focus", onFocus);
	}, []);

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
			const last = messages[messages.length - 1];
			if (!last) return;
			showMessageNotification(
				conversationId ? { ...last, conversationId } : last,
				{
					title: senderTitle || last.sender.name || fallbackTitle,
					icon,
					onClick,
				},
			);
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

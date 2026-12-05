import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Message } from "#/lib/api/schemas";
import { CHAT_TITLE, previewText, titleWithUnread } from "./unread";

export type PermissionState = NotificationPermission | "unsupported";

function readPermission(): PermissionState {
	if (typeof window === "undefined" || !("Notification" in window)) {
		return "unsupported";
	}
	return Notification.permission;
}

/**
 * Unread count in the tab title while the tab is hidden, plus system
 * notifications when the user has granted permission. Permission is only ever
 * requested from `request()` (an explicit user action), never on load.
 */
export function useNotifications(conversationId: string | undefined) {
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

	useEffect(() => {
		const previous = document.title;
		document.title = titleWithUnread(unread, CHAT_TITLE);
		return () => {
			document.title = previous.replace(/^\(\d+\+?\) /, "");
		};
	}, [unread]);

	/** Call with messages from the other side that arrived while hidden. */
	const notify = useCallback(
		(messages: readonly Message[]) => {
			if (messages.length === 0) return;
			setUnread((n) => n + messages.length);
			if (readPermission() !== "granted") return;
			const last = messages[messages.length - 1];
			if (!last) return;
			try {
				const n = new Notification(last.sender.name || "Lucy Queen Zone", {
					body: previewText(last.body),
					tag: conversationId ?? "lqz-chat",
					icon: "/favicon.svg",
				});
				n.onclick = () => {
					window.focus();
					n.close();
				};
			} catch {
				// Some mobile browsers only allow notifications from a service worker.
			}
		},
		[conversationId],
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

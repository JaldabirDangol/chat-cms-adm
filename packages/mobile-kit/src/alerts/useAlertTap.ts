import * as Notifications from "expo-notifications";
import { useEffect, useRef } from "react";

/**
 * Calls `open(conversationId)` once for each tapped message notification, including the
 * tap that started the app.
 */
export function useAlertTap(open: (conversationId: string) => void): void {
	const response = Notifications.useLastNotificationResponse();
	const openRef = useRef(open);
	openRef.current = open;
	useEffect(() => {
		if (
			response?.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER
		) {
			return;
		}
		const id = response.notification.request.content.data?.conversationId;
		// Handled: a remount must not navigate again.
		Notifications.clearLastNotificationResponse();
		if (typeof id === "string") openRef.current(id);
	}, [response]);
}

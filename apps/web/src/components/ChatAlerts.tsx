import type { Conversation, SocketEvent } from "@lqz/chat-core/api/schemas";
import {
	chatKeys,
	conversationQuery,
	meQuery,
} from "@lqz/chat-core/chat/queries";
import { CHIME_GAIN_LOUD } from "@lqz/chat-core/chat/sound";
import { showMessageNotification } from "@lqz/chat-core/chat/useNotifications";
import { useSound } from "@lqz/chat-core/chat/useSound";
import { useRealtime } from "@lqz/chat-core/realtime";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useSupportName } from "#/lib/chat/useSupportName";

/**
 * New-reply alerts on every page except /chat (which has its own): a signed-in
 * customer keeps a live socket while browsing the site, and each message from
 * the team plays the (loud) message sound and shows a system notification —
 * whatever page they're on, tab visible or not. Respects the same "Message
 * sound" switch and notification permission as the chat's details panel.
 * Renders nothing.
 */
export function ChatAlerts() {
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);
	const onChat = pathname === "/chat" || pathname.startsWith("/chat/");

	const me = useQuery({ ...meQuery, enabled: mounted && !onChat });
	const customer = me.data?.role === "customer" ? me.data : null;
	const enabled = mounted && !onChat && customer !== null;

	const qc = useQueryClient();
	const navigate = useNavigate();
	const supportName = useSupportName();
	const { chime } = useSound({ always: true, gain: CHIME_GAIN_LOUD });

	const onEvent = useCallback(
		(ev: SocketEvent) => {
			if (!customer) return;
			if (ev.type === "conversation.updated") {
				qc.setQueryData<Conversation>(
					chatKeys.conversation(customer.id),
					ev.conversation,
				);
				return;
			}
			if (ev.type !== "message.created") return;
			if (ev.message.sender.id === customer.id) return;
			chime({ fromOther: true, inOpenConversation: false });
			showMessageNotification(ev.message, {
				title: supportName,
				onClick: () => void navigate({ to: "/chat" }),
			});
			// Unread badge on the launcher; the thread cache refetches on /chat.
			void qc.invalidateQueries({
				queryKey: conversationQuery(customer.id).queryKey,
			});
		},
		[customer, qc, chime, supportName, navigate],
	);

	useRealtime(enabled, {
		onEvent,
		// A dropped socket can mean the session ended; re-check quietly.
		onClose: () => void qc.invalidateQueries({ queryKey: chatKeys.me }),
	});

	return null;
}

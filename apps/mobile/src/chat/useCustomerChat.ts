/**
 * Everything the customer's thread needs, wired from @lqz/chat-core exactly like the
 * website's `useChat` (apps/web/src/lib/chat/useChat.ts): confirmed messages in the React
 * Query cache, the persistent outbox (stored on the phone, sent in order, retried on
 * reconnect / foreground), the realtime socket with gap-free `after=` catch-up, typing,
 * team presence, read receipts and message alerts (src/alerts.ts). The server
 * pushes to a closed or background app (docs/api/push-v1.md).
 */
import {
	customerMessages,
	markConversationRead,
} from "@lqz/chat-core/api/endpoints";
import type {
	Attachment,
	ChatStatus,
	Conversation,
	Message,
	SocketEvent,
	User,
} from "@lqz/chat-core/api/schemas";
import { sendInput, threadView } from "@lqz/chat-core/chat/outbox";
import {
	authConfigQuery,
	chatKeys,
	chatStatusQuery,
	conversationQuery,
} from "@lqz/chat-core/chat/queries";
import {
	seenMessageId,
	unreadFromOtherSide,
} from "@lqz/chat-core/chat/receipts";
import { notifiable } from "@lqz/chat-core/chat/unread";
import { useMarkRead } from "@lqz/chat-core/chat/useMarkRead";
import { useOutbox } from "@lqz/chat-core/chat/useOutbox";
import { useThread } from "@lqz/chat-core/chat/useThread";
import {
	useTypingIndicators,
	useTypingSender,
} from "@lqz/chat-core/chat/useTyping";
import { useRealtime } from "@lqz/chat-core/realtime";
import { useHaptics } from "@lqz/mobile-kit";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { alerts } from "../alerts";
import { useAppActive } from "./useAppActive";

export function useCustomerChat(user: User, conversationId: string) {
	const qc = useQueryClient();
	const conversationKey = useMemo(
		() => chatKeys.conversation(user.id),
		[user.id],
	);
	const threadKey = useMemo(() => chatKeys.thread(user.id), [user.id]);
	const typing = useTypingIndicators();
	const conversation = useQuery(conversationQuery(user.id));
	const status = useQuery(chatStatusQuery);
	const config = useQuery(authConfigQuery);
	const supportName = config.data?.supportName ?? null;

	const isMine = useCallback(
		(m: Message) => m.sender.id === user.id,
		[user.id],
	);

	// --- Alerts -----------------------------------------------------------------
	const active = useAppActive();
	const focused = useIsFocused();
	const haptics = useHaptics();
	const alertRef = useRef<(m: Message) => void>(() => {});
	alertRef.current = (m) =>
		void alerts.message(m, {
			title: supportName ?? "Lucy’s Queen Zone",
			conversationOpen: focused,
			buzz: () => haptics.play("receive"),
		});
	// Looking at the chat: its notification has done its job.
	useEffect(() => {
		if (active && focused) alerts.clear(conversationId);
	}, [active, focused, conversationId]);

	// --- Messages + outbox ---------------------------------------------------
	const outbox = useOutbox({
		userId: user.id,
		send: (item) => customerMessages.send(sendInput(item)),
		onAck: (message) => thread.ingest([message]),
		// 401 on send: re-check the session (SessionProvider signs out if it ended).
		onReauth: () => void qc.invalidateQueries({ queryKey: chatKeys.me }),
	});
	const { reconcile } = outbox;

	const thread = useThread({
		queryKey: threadKey,
		api: customerMessages,
		onIngest: (incoming, fresh) => {
			reconcile(incoming);
			// In the background every new message counts, also from a reconnect's
			// catch-up; in the foreground only live ones do (onEvent).
			const away = AppState.currentState !== "active";
			const last = notifiable(fresh, user.id, away).at(-1);
			if (last) alertRef.current(last);
		},
	});

	// --- Realtime -------------------------------------------------------------
	const onEvent = useCallback(
		(ev: SocketEvent) => {
			switch (ev.type) {
				case "message.created":
					if (ev.message.conversationId !== conversationId) return;
					typing.clear(conversationId, ev.message.sender.id);
					thread.ingest([ev.message]);
					if (
						ev.message.sender.id !== user.id &&
						AppState.currentState === "active"
					) {
						alertRef.current(ev.message);
					}
					return;
				case "conversation.updated":
					if (ev.conversation.id !== conversationId) return;
					qc.setQueryData<Conversation>(conversationKey, ev.conversation);
					return;
				case "typing":
					if (ev.conversationId !== conversationId) return;
					if (ev.user.id === user.id) return;
					typing.apply(ev);
					return;
				case "presence":
					qc.setQueryData<ChatStatus>(chatKeys.status, {
						agentsOnline: ev.agentsOnline,
					});
					return;
			}
		},
		[conversationId, conversationKey, qc, thread.ingest, typing, user.id],
	);

	const connection = useRealtime(thread.thread.isSuccess, {
		onOpen: () => {
			void outbox.flush();
			typing.reset();
			void thread.catchUpNow();
			void qc.invalidateQueries({ queryKey: conversationKey });
			void qc.invalidateQueries({ queryKey: chatKeys.status });
		},
		// A dropped socket can mean the session ended; re-check quietly.
		onClose: () => void qc.invalidateQueries({ queryKey: chatKeys.me }),
		onEvent,
	});

	const sendFrame = connection.send;
	const typingSender = useTypingSender(
		useCallback(
			(isTyping: boolean) => void sendFrame({ type: "typing", isTyping }),
			[sendFrame],
		),
	);

	const send = useCallback(
		(text: string, attachments: Attachment[] = []) => {
			typingSender.stop();
			const problem = outbox.enqueue(text, undefined, attachments);
			// Now a reply is worth hearing about: ask for notifications (once).
			if (!problem) void alerts.askOnce();
			return problem;
		},
		[outbox.enqueue, typingSender],
	);

	// --- Read receipts --------------------------------------------------------
	const [atBottom, setAtBottom] = useState(true);
	useMarkRead({
		conversationId,
		messages: thread.confirmed,
		isOurs: isMine,
		serverMarker: conversation.data?.customerLastReadMessageId ?? null,
		active: active && atBottom && thread.thread.isSuccess,
		post: markConversationRead,
		onMarked: (id) =>
			qc.setQueryData<Conversation>(conversationKey, (c) =>
				c ? { ...c, customerLastReadMessageId: id, unreadCount: 0 } : c,
			),
	});

	// The app icon count: team messages after our read marker (the server's count until the
	// thread has loaded).
	const marker = conversation.data?.customerLastReadMessageId ?? null;
	const unread = thread.thread.isSuccess
		? unreadFromOtherSide(thread.confirmed, isMine, marker)
		: conversation.data?.unreadCount;
	useEffect(() => {
		if (unread !== undefined) alerts.setBadge(unread);
	}, [unread]);

	const seenId = useMemo(
		() =>
			seenMessageId(
				thread.confirmed,
				isMine,
				conversation.data?.agentLastReadMessageId ?? null,
			),
		[thread.confirmed, isMine, conversation.data?.agentLastReadMessageId],
	);

	const messages = useMemo(
		() => threadView(thread.confirmed, outbox.outbox, user, conversationId),
		[thread.confirmed, outbox.outbox, user, conversationId],
	);

	// One "<support name> is typing", however many agents type (names stay private).
	const typingNames =
		supportName && typing.inConversation(conversationId, user.id).length > 0
			? [supportName]
			: [];

	return {
		thread: thread.thread,
		messages,
		isMine,
		hasMore: thread.hasMore,
		loadOlder: thread.loadOlder,
		loadingOlder: thread.loadingOlder,
		olderError: thread.olderError,
		send,
		retry: outbox.retry,
		discard: outbox.discard,
		typingSender,
		typingNames,
		seenId,
		setAtBottom,
		supportName,
		agentsOnline: status.data?.agentsOnline ?? null,
		connection,
	};
}

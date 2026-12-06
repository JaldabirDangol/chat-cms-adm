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
	chatKeys,
	chatStatusQuery,
	conversationQuery,
} from "@lqz/chat-core/chat/queries";
import { seenMessageId } from "@lqz/chat-core/chat/receipts";
import { CHIME_GAIN_LOUD } from "@lqz/chat-core/chat/sound";
import { notifiable } from "@lqz/chat-core/chat/unread";
import {
	useDocumentVisible,
	useMarkRead,
} from "@lqz/chat-core/chat/useMarkRead";
import { useNotifications } from "@lqz/chat-core/chat/useNotifications";
import { useOutbox } from "@lqz/chat-core/chat/useOutbox";
import { useSound } from "@lqz/chat-core/chat/useSound";
import { useThread } from "@lqz/chat-core/chat/useThread";
import {
	useTypingIndicators,
	useTypingSender,
} from "@lqz/chat-core/chat/useTyping";
import { useRealtime } from "@lqz/chat-core/realtime";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { useSupportName } from "./useSupportName";

/**
 * Everything the customer's thread needs: confirmed messages (React Query
 * cache), the persistent outbox, the realtime socket with gap-free catch-up,
 * typing, team presence, read receipts and notifications. The pieces are the
 * shared ones from @lqz/chat-core; this hook only wires them together.
 */
export function useChat(user: User, conversationId: string) {
	const qc = useQueryClient();
	const conversationKey = useMemo(
		() => chatKeys.conversation(user.id),
		[user.id],
	);
	const threadKey = useMemo(() => chatKeys.thread(user.id), [user.id]);
	const supportName = useSupportName();
	const notifications = useNotifications(conversationId, {
		senderTitle: supportName,
	});
	// Customers: louder chime for every team message (owner's request).
	const sound = useSound({ always: true, gain: CHIME_GAIN_LOUD });
	const { chime } = sound;
	const { notify } = notifications;
	const typing = useTypingIndicators();
	const conversation = useQuery(conversationQuery(user.id));
	const status = useQuery(chatStatusQuery);

	const isMine = useCallback(
		(m: Message) => m.sender.id === user.id,
		[user.id],
	);

	// --- Messages + outbox ---------------------------------------------------
	const outbox = useOutbox({
		userId: user.id,
		send: (item) => customerMessages.send(sendInput(item)),
		onAck: (message) => thread.ingest([message]),
		onReauth: () => void qc.invalidateQueries({ queryKey: chatKeys.me }),
	});
	const { reconcile } = outbox;

	const thread = useThread({
		queryKey: threadKey,
		api: customerMessages,
		onIngest: (incoming, fresh) => {
			reconcile(incoming);
			// Notify unless they're looking at this thread right now.
			const away =
				document.visibilityState === "hidden" || !document.hasFocus();
			notify(notifiable(fresh, user.id, away));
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
					chime({
						fromOther: ev.message.sender.id !== user.id,
						inOpenConversation: true,
					});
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
		[
			conversationId,
			conversationKey,
			qc,
			thread.ingest,
			typing,
			user.id,
			chime,
		],
	);

	const connection = useRealtime(thread.thread.isSuccess, {
		onOpen: () => {
			void outbox.flush();
			// Ephemeral state isn't replayed: start clean and refetch.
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
			return outbox.enqueue(text, undefined, attachments);
		},
		[outbox.enqueue, typingSender],
	);

	// --- Read receipts --------------------------------------------------------
	const visible = useDocumentVisible();
	const [atBottom, setAtBottom] = useState(true);
	useMarkRead({
		conversationId,
		messages: thread.confirmed,
		isOurs: isMine,
		serverMarker: conversation.data?.customerLastReadMessageId ?? null,
		active: visible && atBottom && thread.thread.isSuccess,
		post: markConversationRead,
		onMarked: (id) =>
			qc.setQueryData<Conversation>(conversationKey, (c) =>
				c ? { ...c, customerLastReadMessageId: id, unreadCount: 0 } : c,
			),
	});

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

	// One "Lucy Queen Zone is typing", however many agents type (names stay private).
	const typingNames =
		typing.inConversation(conversationId, user.id).length > 0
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
		agentsOnline: status.data?.agentsOnline ?? null,
		connection,
		notifications,
		sound,
	};
}

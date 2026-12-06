import { ApiError } from "@lqz/chat-core/api/client";
import { agentMessages } from "@lqz/chat-core/api/endpoints";
import type { SocketEvent, User } from "@lqz/chat-core/api/schemas";
import { sendInput } from "@lqz/chat-core/chat/outbox";
import { chatKeys } from "@lqz/chat-core/chat/queries";
import { useNotifications } from "@lqz/chat-core/chat/useNotifications";
import { useOutbox } from "@lqz/chat-core/chat/useOutbox";
import { useSound } from "@lqz/chat-core/chat/useSound";
import { useTypingIndicators } from "@lqz/chat-core/chat/useTyping";
import { type Realtime, useRealtime } from "@lqz/chat-core/realtime";
import type { ComposerHandle } from "@lqz/chat-ui/Composer";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
	createContext,
	type ReactNode,
	type RefObject,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
} from "react";
import {
	applyAgentPresence,
	applyConversation,
	applyCustomerPresence,
	applyMessage,
	deleteConversation,
	getOpenConversation,
	setOpenConversation,
} from "#/lib/inboxCache";
import {
	countsQuery,
	INBOX_TITLE,
	inboxKeys,
	onlineCustomersQuery,
} from "#/lib/inboxQueries";

type Inbox = {
	user: User;
	realtime: Realtime;
	typing: ReturnType<typeof useTypingIndicators>;
	outbox: ReturnType<typeof useOutbox>;
	notifications: ReturnType<typeof useNotifications>;
	sound: ReturnType<typeof useSound>;
	/** Run `fn` after every socket (re)connect; returns an unsubscribe. */
	onReconnect: (fn: () => void) => () => void;
	composer: RefObject<ComposerHandle | null>;
};

const InboxContext = createContext<Inbox | null>(null);

export function useInbox(): Inbox {
	const ctx = useContext(InboxContext);
	if (!ctx) throw new Error("useInbox outside InboxProvider");
	return ctx;
}

/** Debounce counts refetches: a burst of updates costs one request. */
function useDebounced(fn: () => void, ms: number) {
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const ref = useRef(fn);
	ref.current = fn;
	useEffect(() => () => clearTimeout(timer.current), []);
	return useCallback(() => {
		clearTimeout(timer.current);
		timer.current = setTimeout(() => ref.current(), ms);
	}, [ms]);
}

/**
 * One socket, one outbox and one notification channel for the whole
 * dashboard. Socket events update every cached list, conversation and
 * thread, so switching views or conversations never shows stale data.
 */
export function InboxProvider({
	user,
	children,
}: {
	user: User;
	children: ReactNode;
}) {
	const qc = useQueryClient();
	const navigate = useNavigate();
	const uid = user.id;
	const typing = useTypingIndicators();
	const counts = useQuery(countsQuery(uid));
	const notifications = useNotifications(undefined, {
		baseTitle: INBOX_TITLE,
		count: counts.data?.unread ?? 0,
		fallbackTitle: "Customer",
	});
	const sound = useSound();
	const { chime } = sound;
	const reconnectListeners = useRef(new Set<() => void>());
	const notified = useRef(new Set<string>());
	const composer = useRef<ComposerHandle | null>(null);

	const outbox = useOutbox({
		userId: uid,
		send: (item) =>
			item.conversationId
				? agentMessages(item.conversationId).send(sendInput(item))
				: Promise.reject(
						new ApiError(
							422,
							"validation",
							"No conversation for this message.",
						),
					),
		onAck: (message) => void applyMessage(qc, uid, message),
		onReauth: () => void qc.invalidateQueries({ queryKey: chatKeys.me }),
	});
	const { reconcile } = outbox;

	const refreshCounts = useDebounced(
		() => void qc.invalidateQueries({ queryKey: inboxKeys.counts(uid) }),
		300,
	);

	const { notify } = notifications;
	const onEvent = useCallback(
		(ev: SocketEvent) => {
			switch (ev.type) {
				case "message.created": {
					const m = ev.message;
					applyMessage(qc, uid, m);
					reconcile([m]);
					typing.clear(m.conversationId, m.sender.id);
					chime({
						fromOther: m.sender.role === "customer",
						inOpenConversation: getOpenConversation() === m.conversationId,
					});
					void qc.invalidateQueries({
						queryKey: ["inbox", uid, "customer"],
					});
					if (
						m.sender.role === "customer" &&
						document.visibilityState === "hidden" &&
						!notified.current.has(m.id)
					) {
						notified.current.add(m.id);
						notify([m], () =>
							navigate({
								to: "/c/$conversationId",
								params: { conversationId: m.conversationId },
								search: (prev) => ({ view: prev.view ?? "all" }),
							}),
						);
					}
					return;
				}
				case "conversation.updated":
					applyConversation(qc, uid, ev.conversation);
					refreshCounts();
					return;
				case "typing":
					if (ev.user.id !== uid) typing.apply(ev);
					return;
				case "agent.presence":
					applyAgentPresence(qc, uid, ev.agentId, ev.online);
					return;
				case "conversation.deleted":
					deleteConversation(qc, uid, ev.conversationId);
					refreshCounts();
					if (getOpenConversation() === ev.conversationId) {
						setOpenConversation(null);
						navigate({
							to: "/",
							search: (prev) => ({ view: prev.view ?? "all" }),
						});
					}
					return;
				case "customer.updated":
					void qc.invalidateQueries({
						queryKey: inboxKeys.customer(uid, ev.customerId),
					});
					return;
				case "customer.presence":
					applyCustomerPresence(qc, uid, ev.customerId, ev.online);
					return;
				case "presence":
					return; // customer-side event
			}
		},
		[qc, uid, reconcile, typing, notify, navigate, refreshCounts, chime],
	);

	const realtime = useRealtime(true, {
		onOpen: () => {
			void outbox.flush();
			typing.reset();
			// Events aren't replayed: refetch what is shown, drop hidden threads
			// (they reload when opened) and catch up the open one.
			void qc.invalidateQueries({ queryKey: inboxKeys.lists(uid) });
			void qc.invalidateQueries({ queryKey: inboxKeys.counts(uid) });
			void qc.invalidateQueries({ queryKey: inboxKeys.agents(uid) });
			void qc.invalidateQueries({ queryKey: inboxKeys.onlineCustomers(uid) });
			void qc.invalidateQueries({ queryKey: inboxKeys.conversations(uid) });
			qc.removeQueries({ queryKey: inboxKeys.threads(uid), type: "inactive" });
			for (const fn of reconnectListeners.current) fn();
		},
		onClose: () => void qc.invalidateQueries({ queryKey: chatKeys.me }),
		onEvent,
	});

	const onReconnect = useCallback((fn: () => void) => {
		reconnectListeners.current.add(fn);
		return () => {
			reconnectListeners.current.delete(fn);
		};
	}, []);

	const value = useMemo<Inbox>(
		() => ({
			user,
			realtime,
			typing,
			outbox,
			notifications,
			sound,
			onReconnect,
			composer,
		}),
		[user, realtime, typing, outbox, notifications, sound, onReconnect],
	);

	return (
		<InboxContext.Provider value={value}>{children}</InboxContext.Provider>
	);
}

/** Whether a customer has the website chat open right now (green dot). */
export function useCustomerOnline(customerId: string): boolean {
	const { user } = useInbox();
	const online = useQuery({
		...onlineCustomersQuery(user.id),
		select: (ids) => ids.includes(customerId),
	});
	return online.data ?? false;
}

/**
 * One socket and one outbox for the whole team app, like the web inbox's InboxProvider
 * (apps/admin/src/components/InboxProvider.tsx): every socket event updates every cached
 * list, conversation and thread (src/inbox/inboxCache.ts), so switching views or
 * conversations never shows stale data. Customer messages chime, buzz or notify
 * (src/alerts.ts); the server pushes to a closed or background app (docs/api/push-v1.md).
 */
import { ApiError } from "@lqz/chat-core/api/client";
import { agentMessages } from "@lqz/chat-core/api/endpoints";
import type { SocketEvent, User } from "@lqz/chat-core/api/schemas";
import { sendInput } from "@lqz/chat-core/chat/outbox";
import { chatKeys } from "@lqz/chat-core/chat/queries";
import { useOutbox } from "@lqz/chat-core/chat/useOutbox";
import { useTypingIndicators } from "@lqz/chat-core/chat/useTyping";
import { type Realtime, useRealtime } from "@lqz/chat-core/realtime";
import { useHaptics } from "@lqz/mobile-kit";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
} from "react";
import { alerts } from "../alerts";
import {
	applyAgentPresence,
	applyConversation,
	applyCustomerPresence,
	applyMessage,
	deleteConversation,
	findInLists,
	getOpenConversation,
	setOpenConversation,
} from "./inboxCache";
import { countsQuery, inboxKeys, onlineCustomersQuery } from "./inboxQueries";

type Inbox = {
	user: User;
	realtime: Realtime;
	typing: ReturnType<typeof useTypingIndicators>;
	outbox: ReturnType<typeof useOutbox>;
	/** Run `fn` after every socket (re)connect; returns an unsubscribe. */
	onReconnect: (fn: () => void) => () => void;
	/** Conversation ids whose row should glow (a new message arrived while listed). */
	fresh: Set<string>;
};

const InboxContext = createContext<Inbox | null>(null);

export function useInbox(): Inbox {
	const ctx = useContext(InboxContext);
	if (!ctx) throw new Error("useInbox outside InboxProvider");
	return ctx;
}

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

export function InboxProvider({
	user,
	children,
}: {
	user: User;
	children: ReactNode;
}) {
	const qc = useQueryClient();
	const router = useRouter();
	const haptics = useHaptics();
	const uid = user.id;
	const typing = useTypingIndicators();
	const reconnectListeners = useRef(new Set<() => void>());
	const fresh = useRef(new Set<string>()).current;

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

	// The app icon count = conversations with unread customer messages (the Unread tab).
	const unread = useQuery(countsQuery(uid)).data?.unread;
	useEffect(() => {
		if (unread !== undefined) alerts.setBadge(unread);
	}, [unread]);

	const onEvent = useCallback(
		(ev: SocketEvent) => {
			switch (ev.type) {
				case "message.created": {
					const m = ev.message;
					applyMessage(qc, uid, m);
					if (m.sender.role === "customer") {
						fresh.add(m.conversationId);
						const customer = findInLists(qc, uid, m.conversationId)?.customer;
						void alerts.message(m, {
							title: customer?.nickname ?? m.sender.name,
							conversationOpen: getOpenConversation() === m.conversationId,
							buzz: () => haptics.play("receive"),
						});
					}
					reconcile([m]);
					if (m.sender.role === "customer") refreshCounts();
					typing.clear(m.conversationId, m.sender.id);
					void qc.invalidateQueries({ queryKey: ["inbox", uid, "customer"] });
					return;
				}
				case "conversation.updated":
					applyConversation(qc, uid, ev.conversation);
					// Read here or by a teammate: its notification has done its job.
					if (ev.conversation.unreadCount === 0) {
						alerts.clear(ev.conversation.id);
					}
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
					alerts.clear(ev.conversationId);
					refreshCounts();
					if (getOpenConversation() === ev.conversationId) {
						setOpenConversation(null);
						router.dismissTo("/");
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
		[qc, uid, reconcile, typing, refreshCounts, router, fresh, haptics],
	);

	const realtime = useRealtime(true, {
		onOpen: () => {
			void outbox.flush();
			typing.reset();
			// Events aren't replayed: refetch what is shown, drop hidden threads (they
			// reload when opened) and catch up the open one.
			void qc.invalidateQueries({ queryKey: inboxKeys.lists(uid) });
			void qc.invalidateQueries({ queryKey: inboxKeys.counts(uid) });
			void qc.invalidateQueries({ queryKey: inboxKeys.agents(uid) });
			void qc.invalidateQueries({ queryKey: inboxKeys.onlineCustomers(uid) });
			void qc.invalidateQueries({ queryKey: inboxKeys.conversations(uid) });
			qc.removeQueries({ queryKey: inboxKeys.threads(uid), type: "inactive" });
			for (const fn of reconnectListeners.current) fn();
		},
		// A dropped socket can mean the session ended; re-check quietly.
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
		() => ({ user, realtime, typing, outbox, onReconnect, fresh }),
		[user, realtime, typing, outbox, onReconnect, fresh],
	);

	return (
		<InboxContext.Provider value={value}>{children}</InboxContext.Provider>
	);
}

/** Whether a customer has a chat open right now (green dot). */
export function useCustomerOnline(customerId: string): boolean {
	const { user } = useInbox();
	const online = useQuery({
		...onlineCustomersQuery(user.id),
		select: (ids) => ids.includes(customerId),
	});
	return online.data ?? false;
}

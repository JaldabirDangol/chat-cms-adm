/**
 * One socket and one outbox for the whole team app, like the web inbox's InboxProvider
 * (apps/admin/src/components/InboxProvider.tsx): every socket event updates every cached
 * list, conversation and thread (src/inbox/inboxCache.ts), so switching views or
 * conversations never shows stale data. Browser-only parts (tab title, desktop
 * notifications, chime) are left for push (step 11).
 */
import { ApiError } from "@lqz/chat-core/api/client";
import { agentMessages } from "@lqz/chat-core/api/endpoints";
import type { SocketEvent, User } from "@lqz/chat-core/api/schemas";
import { sendInput } from "@lqz/chat-core/chat/outbox";
import { chatKeys } from "@lqz/chat-core/chat/queries";
import { useOutbox } from "@lqz/chat-core/chat/useOutbox";
import { useTypingIndicators } from "@lqz/chat-core/chat/useTyping";
import { type Realtime, useRealtime } from "@lqz/chat-core/realtime";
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
import {
	applyAgentPresence,
	applyConversation,
	applyCustomerPresence,
	applyMessage,
	deleteConversation,
	getOpenConversation,
	setOpenConversation,
} from "./inboxCache";
import { inboxKeys, onlineCustomersQuery } from "./inboxQueries";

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

	const onEvent = useCallback(
		(ev: SocketEvent) => {
			switch (ev.type) {
				case "message.created": {
					const m = ev.message;
					if (m.sender.role === "customer") fresh.add(m.conversationId);
					applyMessage(qc, uid, m);
					reconcile([m]);
					typing.clear(m.conversationId, m.sender.id);
					void qc.invalidateQueries({ queryKey: ["inbox", uid, "customer"] });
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
		[qc, uid, reconcile, typing, refreshCounts, router, fresh],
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

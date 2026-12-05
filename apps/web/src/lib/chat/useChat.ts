import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { listMessages, sendMessage } from "#/lib/api/endpoints";
import {
	type Message,
	sendMessageInputSchema,
	type User,
} from "#/lib/api/schemas";
import { useRealtime } from "#/lib/realtime";
import {
	applyMessages,
	applyOlderPage,
	catchUp,
	newestId,
	oldestId,
	type ThreadState,
	unseen,
} from "./messages";
import {
	classifySendError,
	createOutboxItem,
	failureMessage,
	nextPending,
	threadView,
} from "./outbox";
import { emptyOutbox, OutboxStore, uuid } from "./outboxStore";
import { chatKeys } from "./queries";
import { notifiable } from "./unread";
import { backoffDelay } from "./urls";
import { useNotifications } from "./useNotifications";

/**
 * Everything the signed-in thread needs: confirmed messages (React Query
 * cache), the persistent outbox, the realtime socket with gap-free catch-up,
 * and unread/notification handling.
 */
export function useChat(user: User, conversationId: string) {
	const qc = useQueryClient();
	const threadKey = useMemo(() => chatKeys.thread(user.id), [user.id]);
	const notifications = useNotifications(conversationId);
	const { notify } = notifications;

	// --- Confirmed messages -------------------------------------------------
	const thread = useQuery({
		queryKey: threadKey,
		queryFn: async ({ signal }): Promise<ThreadState> => {
			const page = await listMessages({}, signal);
			const prev = qc.getQueryData<ThreadState>(threadKey);
			// Keep anything already known (e.g. older pages) when refetching.
			return prev
				? { ...applyMessages(prev, page.messages), hasMore: prev.hasMore }
				: { messages: page.messages, hasMore: page.hasMore };
		},
		staleTime: Number.POSITIVE_INFINITY,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	});

	// --- Outbox ---------------------------------------------------------------
	const store = useMemo(() => new OutboxStore(user.id), [user.id]);
	const outbox = useSyncExternalStore(store.subscribe, store.get, emptyOutbox);

	/** Merge confirmed messages from any source; notify about fresh ones. */
	const ingest = useCallback(
		(incoming: readonly Message[]) => {
			if (incoming.length === 0) return;
			let fresh: Message[] = [];
			qc.setQueryData<ThreadState>(threadKey, (old) => {
				if (!old) return old; // initial load + catch-up will cover it
				fresh = unseen(old.messages, incoming);
				return applyMessages(old, incoming);
			});
			store.reconcile(incoming);
			notify(notifiable(fresh, user.id, document.visibilityState === "hidden"));
		},
		[qc, threadKey, store, notify, user.id],
	);

	// --- Sending ----------------------------------------------------------------
	const flushing = useRef(false);
	const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);

	const flush = useCallback(async () => {
		if (flushing.current) return;
		flushing.current = true;
		clearTimeout(retryTimer.current);
		try {
			for (;;) {
				const item = nextPending(store.get());
				if (!item) break;
				try {
					const message = await sendMessage({
						body: item.body,
						clientId: item.clientId,
					});
					ingest([message]);
					store.remove(item.clientId); // only after the ack
				} catch (e) {
					const kind = classifySendError(e);
					if (kind === "fail") {
						store.fail(item.clientId, failureMessage(e));
						continue;
					}
					if (kind === "reauth") {
						// Session gone: keep the item (stored per user) and re-check.
						void qc.invalidateQueries({ queryKey: chatKeys.me });
						break;
					}
					store.attemptFailed(item.clientId);
					const attempts = store.find(item.clientId)?.attempts ?? 1;
					retryTimer.current = setTimeout(
						() => void flushRef.current(),
						backoffDelay(attempts - 1),
					);
					break;
				}
			}
		} finally {
			flushing.current = false;
		}
	}, [store, ingest, qc]);
	const flushRef = useRef(flush);
	flushRef.current = flush;

	/** Validate, persist to the outbox, show instantly, then send. */
	const send = useCallback(
		(text: string): string | null => {
			const clientId = uuid();
			const parsed = sendMessageInputSchema.safeParse({ body: text, clientId });
			if (!parsed.success) {
				return parsed.error.issues[0]?.message ?? "Invalid message.";
			}
			store.add(createOutboxItem(parsed.data.body, clientId, new Date()));
			void flush();
			return null;
		},
		[store, flush],
	);

	const retry = useCallback(
		(clientId: string) => {
			store.retry(clientId);
			void flush();
		},
		[store, flush],
	);

	const discard = useCallback(
		(clientId: string) => store.remove(clientId),
		[store],
	);

	// Retry pending sends on page load, `online` and tab focus. Uses the ref so
	// the listeners are bound once, not on every render.
	useEffect(() => {
		void flushRef.current();
		const kick = () => {
			if (document.visibilityState === "visible") void flushRef.current();
		};
		window.addEventListener("online", kick);
		window.addEventListener("focus", kick);
		document.addEventListener("visibilitychange", kick);
		return () => {
			window.removeEventListener("online", kick);
			window.removeEventListener("focus", kick);
			document.removeEventListener("visibilitychange", kick);
			clearTimeout(retryTimer.current);
		};
	}, []);

	// --- Realtime + catch-up ------------------------------------------------
	const catchingUp = useRef(false);
	const onOpen = useCallback(async () => {
		void flush();
		if (catchingUp.current) return;
		catchingUp.current = true;
		try {
			// The socket only connects after the first page loaded, and catch-up
			// runs after the socket is subscribed, so nothing falls in between.
			const state = qc.getQueryData<ThreadState>(threadKey);
			const after = newestId(state);
			if (after) {
				await catchUp(
					after,
					(cursor) => listMessages({ after: cursor, limit: 100 }),
					ingest,
				);
			} else {
				const page = await listMessages({ limit: 100 });
				ingest(page.messages);
			}
		} catch {
			// Next reconnect or refetch retries.
		} finally {
			catchingUp.current = false;
		}
	}, [flush, qc, threadKey, ingest]);

	const onClose = useCallback(() => {
		// A dropped socket can mean the session ended; re-check quietly.
		void qc.invalidateQueries({ queryKey: chatKeys.me });
	}, [qc]);

	const connection = useRealtime(thread.isSuccess, {
		onOpen,
		onClose,
		onMessage: (m) => ingest([m]),
	});

	// --- Older history ------------------------------------------------------
	const [loadingOlder, setLoadingOlder] = useState(false);
	const [olderError, setOlderError] = useState(false);
	const loadOlder = useCallback(async () => {
		const state = qc.getQueryData<ThreadState>(threadKey);
		const before = oldestId(state);
		if (!state?.hasMore || !before || loadingOlder) return;
		setLoadingOlder(true);
		setOlderError(false);
		try {
			const page = await listMessages({ before, limit: 50 });
			qc.setQueryData<ThreadState>(threadKey, (old) =>
				old ? applyOlderPage(old, page) : old,
			);
		} catch {
			setOlderError(true);
		} finally {
			setLoadingOlder(false);
		}
	}, [qc, threadKey, loadingOlder]);

	const messages = useMemo(
		() => threadView(thread.data?.messages ?? [], outbox, user, conversationId),
		[thread.data, outbox, user, conversationId],
	);

	return {
		thread,
		messages,
		hasMore: thread.data?.hasMore ?? false,
		loadOlder,
		loadingOlder,
		olderError,
		send,
		retry,
		discard,
		connection,
		notifications,
	};
}

import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useSyncExternalStore,
} from "react";
import {
	type Attachment,
	type Message,
	sendMessageInputSchema,
} from "../api/schemas";
import {
	classifySendError,
	createOutboxItem,
	failureMessage,
	nextPending,
	type OutboxItem,
} from "./outbox";
import { emptyOutbox, OutboxStore, uuid } from "./outboxStore";
import { backoffDelay } from "./urls";

/**
 * The persistent outbox for one user plus the sender that drains it. Sends
 * go one at a time, oldest first, so order is preserved (per conversation
 * too, for agents). Pending items are retried on mount, `online`, tab focus
 * and whenever `flush()` is called (e.g. on socket reconnect).
 */
export function useOutbox({
	userId,
	send,
	onAck,
	onReauth,
}: {
	userId: string;
	/** POST the item; resolves with the confirmed message. */
	send: (item: OutboxItem) => Promise<Message>;
	/** A confirmed message from our own send (merge it into its thread). */
	onAck: (message: Message) => void;
	/** 401: the session is gone. The item stays (stored per user). */
	onReauth: () => void;
}) {
	const store = useMemo(() => new OutboxStore(userId), [userId]);
	const outbox = useSyncExternalStore(store.subscribe, store.get, emptyOutbox);
	const cb = useRef({ send, onAck, onReauth });
	cb.current = { send, onAck, onReauth };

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
					const message = await cb.current.send(item);
					cb.current.onAck(message);
					store.reconcile([message]);
					store.remove(item.clientId); // only after the ack
				} catch (e) {
					const kind = classifySendError(e);
					if (kind === "fail") {
						store.fail(item.clientId, failureMessage(e));
						continue;
					}
					if (kind === "reauth") {
						cb.current.onReauth();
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
	}, [store]);
	const flushRef = useRef(flush);
	flushRef.current = flush;

	/** Validate, persist, show instantly, then send. Returns a validation message or null. */
	const enqueue = useCallback(
		(
			text: string,
			conversationId?: string,
			attachments: readonly Attachment[] = [],
		): string | null => {
			const clientId = uuid();
			const parsed = sendMessageInputSchema.safeParse({
				body: text,
				clientId,
				attachmentIds: attachments.map((a) => a.id),
			});
			if (!parsed.success) {
				return parsed.error.issues[0]?.message ?? "Invalid message.";
			}
			store.add(
				createOutboxItem(
					parsed.data.body,
					clientId,
					new Date(),
					conversationId,
					attachments,
				),
			);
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

	const reconcile = useCallback(
		(confirmed: readonly Message[]) => store.reconcile(confirmed),
		[store],
	);

	// Retry pending sends on page load, `online` and tab focus.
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

	return { outbox, enqueue, retry, discard, flush, reconcile };
}

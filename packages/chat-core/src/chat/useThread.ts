import {
	type QueryClient,
	type QueryKey,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import type { MessageApi } from "../api/endpoints";
import type { Message } from "../api/schemas";
import {
	applyMessages,
	applyOlderPage,
	catchUp,
	newestId,
	oldestId,
	type ThreadState,
	unseen,
} from "./messages";

/**
 * Merge confirmed messages into a cached thread. Returns the ones that were
 * new. A thread that isn't loaded yet is left alone: its first load and
 * catch-up will include them.
 */
export function ingestThread(
	qc: QueryClient,
	key: QueryKey,
	incoming: readonly Message[],
): Message[] {
	if (incoming.length === 0) return [];
	let fresh: Message[] = [];
	qc.setQueryData<ThreadState>(key, (old) => {
		if (!old) return old;
		fresh = unseen(old.messages, incoming);
		return applyMessages(old, incoming);
	});
	return fresh;
}

/**
 * Confirmed messages of one thread in the React Query cache: first page,
 * older pages on demand, and gap-free catch-up with `after=` (call
 * `catchUpNow` on every socket (re)connect). `onIngest` sees every batch
 * merged by the catch-up so callers can reconcile the outbox and notify.
 */
export function useThread({
	queryKey,
	api,
	enabled = true,
	onIngest,
}: {
	queryKey: QueryKey;
	api: MessageApi;
	enabled?: boolean;
	onIngest?: (incoming: readonly Message[], fresh: Message[]) => void;
}) {
	const qc = useQueryClient();
	const apiRef = useRef(api);
	apiRef.current = api;
	const onIngestRef = useRef(onIngest);
	onIngestRef.current = onIngest;

	const thread = useQuery({
		queryKey,
		queryFn: async ({ signal }): Promise<ThreadState> => {
			const page = await apiRef.current.list({}, signal);
			const prev = qc.getQueryData<ThreadState>(queryKey);
			// Keep anything already known (e.g. older pages) when refetching.
			return prev
				? { ...applyMessages(prev, page.messages), hasMore: prev.hasMore }
				: { messages: page.messages, hasMore: page.hasMore };
		},
		enabled,
		staleTime: Number.POSITIVE_INFINITY,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	});

	const ingest = useCallback(
		(incoming: readonly Message[]) => {
			const fresh = ingestThread(qc, queryKey, incoming);
			onIngestRef.current?.(incoming, fresh);
			return fresh;
		},
		[qc, queryKey],
	);

	const catchingUp = useRef(false);
	/** Fetch everything newer than the newest known message, page by page. */
	const catchUpNow = useCallback(async () => {
		if (catchingUp.current) return;
		const state = qc.getQueryData<ThreadState>(queryKey);
		if (!state) return; // not loaded: the first load is the catch-up
		catchingUp.current = true;
		try {
			const after = newestId(state);
			if (after) {
				await catchUp(
					after,
					(cursor) => apiRef.current.list({ after: cursor, limit: 100 }),
					ingest,
				);
			} else {
				const page = await apiRef.current.list({ limit: 100 });
				ingest(page.messages);
			}
		} catch {
			// The next reconnect retries.
		} finally {
			catchingUp.current = false;
		}
	}, [qc, queryKey, ingest]);

	const [loadingOlder, setLoadingOlder] = useState(false);
	const [olderError, setOlderError] = useState(false);
	const loadOlder = useCallback(async () => {
		const state = qc.getQueryData<ThreadState>(queryKey);
		const before = oldestId(state);
		if (!state?.hasMore || !before || loadingOlder) return;
		setLoadingOlder(true);
		setOlderError(false);
		try {
			const page = await apiRef.current.list({ before, limit: 50 });
			qc.setQueryData<ThreadState>(queryKey, (old) =>
				old ? applyOlderPage(old, page) : old,
			);
		} catch {
			setOlderError(true);
		} finally {
			setLoadingOlder(false);
		}
	}, [qc, queryKey, loadingOlder]);

	return {
		thread,
		confirmed: thread.data?.messages ?? EMPTY,
		hasMore: thread.data?.hasMore ?? false,
		ingest,
		catchUpNow,
		loadOlder,
		loadingOlder,
		olderError,
	};
}

const EMPTY: Message[] = [];

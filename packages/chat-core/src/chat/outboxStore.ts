import type { Message } from "../api/schemas";
import { cryptoUuid, getPlatform, type KeyValueStorage } from "../platform";
import {
	enqueue,
	markAttemptFailed,
	markFailed,
	markRetry,
	type OutboxItem,
	outboxStorageKey,
	parseOutbox,
	reconcile,
	removeItem,
	serializeOutbox,
} from "./outbox";

const EMPTY: OutboxItem[] = [];

/**
 * Storage-backed outbox for one user (localStorage in browsers, the app's
 * storage on phones; see platform.ts), observable with
 * `useSyncExternalStore`. Every change is written to storage synchronously,
 * so a message survives a reload or crash the moment it is enqueued.
 * Other browser tabs' changes are picked up through the `storage` event.
 */
export class OutboxStore {
	private items: OutboxItem[];
	private readonly key: string;
	private readonly listeners = new Set<() => void>();

	constructor(
		private readonly userId: string,
		private readonly storage: KeyValueStorage | null = getPlatform().storage(),
		key: string = outboxStorageKey(userId),
	) {
		this.key = key;
		this.items = parseOutbox(this.storage?.getItem(this.key) ?? null);
	}

	get = (): OutboxItem[] => this.items;

	subscribe = (fn: () => void): (() => void) => {
		this.listeners.add(fn);
		const stopSync = getPlatform().onStorageChange(this.key, (value) => {
			this.items = parseOutbox(value);
			fn();
		});
		return () => {
			this.listeners.delete(fn);
			stopSync();
		};
	};

	private set(next: OutboxItem[]) {
		if (next === this.items) return;
		this.items = next;
		try {
			if (next.length === 0) this.storage?.removeItem(this.key);
			else this.storage?.setItem(this.key, serializeOutbox(next));
		} catch {
			// Storage full or blocked: keep working in memory.
		}
		for (const fn of this.listeners) fn();
	}

	add(item: OutboxItem) {
		this.set(enqueue(this.items, item));
	}
	remove(clientId: string) {
		this.set(removeItem(this.items, clientId));
	}
	attemptFailed(clientId: string) {
		this.set(markAttemptFailed(this.items, clientId));
	}
	fail(clientId: string, error: string) {
		this.set(markFailed(this.items, clientId, error));
	}
	retry(clientId: string) {
		this.set(markRetry(this.items, clientId));
	}
	reconcile(confirmed: readonly Message[]) {
		this.set(reconcile(this.items, confirmed, this.userId));
	}
	find(clientId: string): OutboxItem | undefined {
		return this.items.find((i) => i.clientId === clientId);
	}
}

export const emptyOutbox = (): OutboxItem[] => EMPTY;

/** RFC 4122 v4 UUID. Kept for existing imports; new code uses `getPlatform().uuid()`. */
export const uuid = cryptoUuid;

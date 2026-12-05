import type { Message } from "../api/schemas";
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
 * localStorage-backed outbox for one user, observable with
 * `useSyncExternalStore`. Every change is written to storage synchronously,
 * so a message survives a reload or crash the moment it is enqueued.
 * Other tabs' changes are picked up through the `storage` event.
 */
export class OutboxStore {
	private items: OutboxItem[];
	private readonly key: string;
	private readonly listeners = new Set<() => void>();

	constructor(
		private readonly userId: string,
		private readonly storage: Storage | null = safeStorage(),
		key: string = outboxStorageKey(userId),
	) {
		this.key = key;
		this.items = parseOutbox(this.storage?.getItem(this.key) ?? null);
	}

	get = (): OutboxItem[] => this.items;

	subscribe = (fn: () => void): (() => void) => {
		this.listeners.add(fn);
		const onStorage = (e: StorageEvent) => {
			if (e.key !== this.key) return;
			this.items = parseOutbox(e.newValue);
			fn();
		};
		if (typeof window !== "undefined") {
			window.addEventListener("storage", onStorage);
		}
		return () => {
			this.listeners.delete(fn);
			if (typeof window !== "undefined") {
				window.removeEventListener("storage", onStorage);
			}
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

function safeStorage(): Storage | null {
	try {
		return typeof window !== "undefined" ? window.localStorage : null;
	} catch {
		return null;
	}
}

/** RFC 4122 v4 UUID; falls back to getRandomValues outside secure contexts. */
export function uuid(): string {
	if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
	const b = crypto.getRandomValues(new Uint8Array(16));
	b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
	b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
	const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

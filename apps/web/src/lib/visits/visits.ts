import { apiFetch } from "@lqz/chat-core/api/client";
import { uuid } from "@lqz/chat-core/chat/outboxStore";

/** Page views for the team's Visitors page (docs/api/visitors-v1.md). */

export const VISITOR_KEY = "lqz:visitor";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Visit = {
	visitorId: string;
	path: string;
	timezone: string;
	referrer: string;
};

type VisitorStorage = Pick<Storage, "getItem" | "setItem">;

export type VisitEnv = {
	/** May throw: browsers can block storage. */
	storage: () => VisitorStorage;
	timezone: () => string;
	referrer: () => string;
	newId: () => string;
	send: (visit: Visit) => Promise<void>;
};

/**
 * Reports each page once; the same path again (a re-render, StrictMode) is ignored.
 * Only the first page of a page load has a referrer: later ones come from our own links.
 * Never throws: counting visits must not affect the page.
 */
export function createVisitReporter(env: VisitEnv) {
	let visitorId: string | null = null;
	let lastPath: string | null = null;

	return (path: string): void => {
		if (path === lastPath) return;
		const first = lastPath === null;
		lastPath = path;
		try {
			visitorId ??= loadVisitorId(env.storage, env.newId);
			env
				.send({
					visitorId,
					path,
					timezone: env.timezone(),
					referrer: first ? env.referrer() : "",
				})
				.catch(() => {});
		} catch {
			// Not counted.
		}
	};
}

/** This browser's random id, created on the first visit. Not saved when storage is blocked. */
export function loadVisitorId(
	storage: () => VisitorStorage,
	newId: () => string,
): string {
	try {
		const saved = storage().getItem(VISITOR_KEY);
		if (saved && UUID.test(saved)) return saved;
	} catch {
		return newId();
	}
	const id = newId();
	try {
		storage().setItem(VISITOR_KEY, id);
	} catch {
		// Full or read-only: the id lasts until the page is reloaded.
	}
	return id;
}

function browserTimeZone(): string {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
	} catch {
		return "";
	}
}

/** One per page load. Call it in the browser only. */
export const reportVisit = createVisitReporter({
	storage: () => window.localStorage,
	timezone: browserTimeZone,
	referrer: () => document.referrer,
	newId: uuid,
	send: (body) => apiFetch("/api/visits", undefined, { method: "POST", body }),
});

import { QueryClient } from "@tanstack/react-query";
import { isApiError } from "./api/client";

/** How often a screen that never loaded tries again while the API can't be reached. */
export const UNREACHABLE_RETRY_MS = 10_000;

/**
 * `refetchInterval` for the mobile apps: a query with nothing to show because the API was
 * unreachable keeps trying, so a screen opened offline loads once the connection is back.
 * Loaded queries and normal 4xx answers are left alone.
 */
export function unreachableRetryInterval(query: {
	state: { status: string; data: unknown; error: unknown };
}): number | false {
	const { status, data, error } = query.state;
	return status === "error" &&
		data === undefined &&
		isApiError(error) &&
		error.isUnavailable
		? UNREACHABLE_RETRY_MS
		: false;
}

/** One QueryClient per router — i.e. per request on the server, one in the browser. */
export function createQueryClient(): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: {
				// Don't retry normal 4xx answers; retry an unreachable API once.
				retry: (count, error) =>
					isApiError(error) && !error.isUnavailable ? false : count < 1,
				refetchOnWindowFocus: false,
			},
		},
	});
}

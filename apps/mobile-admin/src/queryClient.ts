import { isApiError } from "@lqz/chat-core/api/client";
import { unreachableRetryInterval } from "@lqz/chat-core/queryClient";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { unauthorizedHandler } from "./auth/SessionProvider";

const on401 = (e: unknown) => {
	if (isApiError(e) && e.status === 401) unauthorizedHandler.current();
};

/**
 * One QueryClient for the app. Same retry rule as web (chat-core's createQueryClient);
 * additionally any 401 from a query or mutation signs out locally, and a screen that
 * couldn't reach the API keeps trying.
 */
export function createAppQueryClient(): QueryClient {
	return new QueryClient({
		queryCache: new QueryCache({ onError: on401 }),
		mutationCache: new MutationCache({ onError: on401 }),
		defaultOptions: {
			queries: {
				retry: (count, error) =>
					isApiError(error) && !error.isUnavailable ? false : count < 1,
				refetchOnWindowFocus: false,
				refetchInterval: unreachableRetryInterval,
			},
		},
	});
}

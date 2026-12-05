import { authConfigQuery } from "@lqz/chat-core/chat/queries";
import { useQuery } from "@tanstack/react-query";
import { site } from "#/content/site";

/**
 * The name customers see for the support team (API `SUPPORT_NAME`, from
 * /api/auth/config). Falls back to the site name while loading.
 */
export function useSupportName(): string {
	const config = useQuery({ ...authConfigQuery, staleTime: 5 * 60_000 });
	return config.data?.supportName ?? site.name;
}

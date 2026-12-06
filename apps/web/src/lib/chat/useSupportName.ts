import { authConfigQuery } from "@lqz/chat-core/chat/queries";
import { useQuery } from "@tanstack/react-query";
import { useSite } from "#/lib/cms/useSite";

/**
 * The name customers see for the support team (API `SUPPORT_NAME`, from
 * /api/auth/config). Falls back to the site name while loading.
 */
export function useSupportName(): string {
	const site = useSite();
	const config = useQuery({ ...authConfigQuery, staleTime: 5 * 60_000 });
	return config.data?.supportName ?? site.name;
}

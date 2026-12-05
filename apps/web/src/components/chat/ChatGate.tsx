import type { User } from "@lqz/chat-core/api/schemas";
import { authConfigQuery, meQuery } from "@lqz/chat-core/chat/queries";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useSignOut } from "#/lib/chat/useSignOut";
import { ChatOffline, ChatSkeleton } from "./ChatStates";
import { SignInPanel } from "./SignInPanel";

/**
 * Everything in the chat area (/chat, /chat/gallery) needs a signed-in user:
 * this shows loading / offline / Google sign-in until there is one. Runs in the
 * browser only (the API cookie isn't forwarded during SSR), so the server
 * renders the skeleton.
 */
export function ChatGate({
	redirect,
	authError,
	children,
}: {
	/** Where Google sign-in returns to. */
	redirect: string;
	authError: boolean;
	children: (
		user: User,
		session: { onSignOut: () => void; signingOut: boolean },
	) => ReactNode;
}) {
	const me = useQuery(meQuery);
	const config = useQuery({ ...authConfigQuery, enabled: me.data === null });
	const { signOut, signingOut } = useSignOut();

	const retry = () => {
		void me.refetch();
		if (me.data === null) void config.refetch();
	};

	if (me.isPending) return <ChatSkeleton />;
	if (me.isError && me.data === undefined) {
		return <ChatOffline onRetry={retry} retrying={me.isFetching} />;
	}
	const user = me.data;
	if (!user) {
		if (config.isPending) return <ChatSkeleton />;
		if (config.isError) {
			return (
				<ChatOffline
					onRetry={retry}
					retrying={config.isFetching || me.isFetching}
				/>
			);
		}
		return (
			<SignInPanel
				config={config.data}
				authError={authError}
				redirect={redirect}
			/>
		);
	}
	return children(user, { onSignOut: signOut, signingOut });
}

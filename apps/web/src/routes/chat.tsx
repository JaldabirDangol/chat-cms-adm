import { isApiError } from "@lqz/chat-core/api/client";
import type { User } from "@lqz/chat-core/api/schemas";
import { conversationQuery } from "@lqz/chat-core/chat/queries";
import { CHAT_TITLE } from "@lqz/chat-core/chat/unread";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ChatGate } from "#/components/chat/ChatGate";
import { ChatShell } from "#/components/chat/ChatShell";
import {
	ChatNotice,
	ChatOffline,
	ChatSkeleton,
} from "#/components/chat/ChatStates";
import { ChatThread } from "#/components/chat/ChatThread";
import { privatePageHead, useSite } from "#/lib/cms/useSite";

const searchSchema = z.object({
	auth_error: z.coerce.string().optional().catch(undefined),
});

export const Route = createFileRoute("/chat")({
	validateSearch: searchSchema,
	// Needs a sign-in: nothing for search engines here.
	head: () => privatePageHead(CHAT_TITLE),
	component: ChatPage,
});

/** Full-viewport chat, laid out like the agent inbox (rail · thread · details). */
function ChatPage() {
	const site = useSite();
	const { auth_error } = Route.useSearch();
	return (
		<>
			<h1 className="sr-only">Chat with {site.name} support</h1>
			<ChatShell>
				<ChatGate redirect="/chat" authError={auth_error === "1"}>
					{(user, session) => <SignedIn user={user} {...session} />}
				</ChatGate>
			</ChatShell>
		</>
	);
}

function SignedIn({
	user,
	onSignOut,
	signingOut,
}: {
	user: User;
	onSignOut: () => void;
	signingOut: boolean;
}) {
	const conversation = useQuery({
		...conversationQuery(user.id),
		enabled: user.role === "customer",
	});

	if (user.role === "agent") {
		return (
			<ChatNotice
				tone="neutral"
				tag="Agent account"
				heading="You’re signed in as an agent."
				text="This chat is for customers. Answer them from the support dashboard (LQZ Inbox), or sign in here with a customer account to try the chat."
				action={{ label: "Sign out", onClick: onSignOut, busy: signingOut }}
			/>
		);
	}
	if (conversation.isPending) return <ChatSkeleton />;
	if (conversation.isError) {
		const e = conversation.error;
		if (isApiError(e) && !e.isUnavailable) {
			return (
				<ChatNotice
					tone="error"
					tag={`Error ${e.status}`}
					heading="We couldn’t open your conversation."
					text={e.message}
					action={{
						label: "Try again",
						onClick: () => void conversation.refetch(),
						busy: conversation.isFetching,
					}}
					secondary={{ label: "Sign out", onClick: onSignOut }}
				/>
			);
		}
		return (
			<ChatOffline
				onRetry={() => void conversation.refetch()}
				retrying={conversation.isFetching}
			/>
		);
	}

	return (
		<ChatThread
			key={user.id}
			user={user}
			conversationId={conversation.data.id}
			onSignOut={onSignOut}
			signingOut={signingOut}
		/>
	);
}

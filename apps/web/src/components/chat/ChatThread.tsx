import type { User } from "#/lib/api/schemas";
import { useChat } from "#/lib/chat/useChat";
import { ChatHeader } from "./ChatHeader";
import { ChatOffline, ChatSkeleton } from "./ChatStates";
import { Composer } from "./Composer";
import { MessageList } from "./MessageList";

export function ChatThread({
	user,
	conversationId,
	onSignOut,
	signingOut,
}: {
	user: User;
	conversationId: string;
	onSignOut: () => void;
	signingOut: boolean;
}) {
	const chat = useChat(user, conversationId);

	if (chat.thread.isPending) return <ChatSkeleton />;
	if (chat.thread.isError) {
		return (
			<ChatOffline
				onRetry={() => void chat.thread.refetch()}
				retrying={chat.thread.isFetching}
			/>
		);
	}

	return (
		<>
			<ChatHeader
				user={user}
				connection={chat.connection.state}
				hasConnected={chat.connection.hasConnected}
				permission={chat.notifications.permission}
				onEnableNotifications={() => void chat.notifications.request()}
				onSignOut={onSignOut}
				signingOut={signingOut}
			/>
			<MessageList
				messages={chat.messages}
				myId={user.id}
				hasMore={chat.hasMore}
				loadingOlder={chat.loadingOlder}
				olderError={chat.olderError}
				onLoadOlder={chat.loadOlder}
				onRetry={chat.retry}
				onDiscard={chat.discard}
			/>
			<Composer onSend={chat.send} />
		</>
	);
}

import type { User } from "@lqz/chat-core/api/schemas";
import { SupportAvatar } from "@lqz/chat-ui/Avatar";
import { Composer } from "@lqz/chat-ui/Composer";
import { MessageList } from "@lqz/chat-ui/MessageList";
import { site } from "#/content/site";
import { useChat } from "#/lib/chat/useChat";
import { ChatHeader } from "./ChatHeader";
import { ChatOffline, ChatSkeleton } from "./ChatStates";

const supportAvatar = () => <SupportAvatar className="size-8" />;
const agentLabel = (m: { sender: { name: string } }, ours: boolean) =>
	ours ? null : (
		<>
			{m.sender.name}
			<span className="text-ink-2/60"> · Support</span>
		</>
	);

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
				agentsOnline={chat.agentsOnline}
				permission={chat.notifications.permission}
				onEnableNotifications={() => void chat.notifications.request()}
				onSignOut={onSignOut}
				signingOut={signingOut}
			/>
			<MessageList
				messages={chat.messages}
				myId={user.id}
				isOurs={chat.isMine}
				otherAvatar={supportAvatar}
				groupLabel={agentLabel}
				seenId={chat.seenId}
				typing={chat.typingNames}
				typingAvatar={<SupportAvatar className="mb-6 size-8" />}
				empty={<EmptyThread />}
				hasMore={chat.hasMore}
				loadingOlder={chat.loadingOlder}
				olderError={chat.olderError}
				onLoadOlder={chat.loadOlder}
				onRetry={chat.retry}
				onDiscard={chat.discard}
				onAtBottomChange={chat.setAtBottom}
			/>
			<Composer
				onSend={chat.send}
				label="Message Lucy Queen Zone Support"
				autoFocus
				onDraftChange={(hasText) => chat.typingSender.input(hasText)}
				onStopTyping={() => chat.typingSender.stop()}
				className="bg-bg md:bg-bg-2"
			/>
		</>
	);
}

function EmptyThread() {
	return (
		<div className="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center">
			<div className="ticks dot-grid grid size-28 place-items-center">
				<SupportAvatar className="size-12" />
			</div>
			<p className="label mt-6">New conversation</p>
			<p className="mt-3 max-w-xs font-display text-xl leading-snug font-medium tracking-tight text-balance">
				{site.chat.emptyThread}
			</p>
		</div>
	);
}

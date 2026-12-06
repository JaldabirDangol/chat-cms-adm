import type { User } from "@lqz/chat-core/api/schemas";
import { SupportAvatar } from "@lqz/chat-ui/Avatar";
import { Composer } from "@lqz/chat-ui/Composer";
import { Drawer } from "@lqz/chat-ui/Drawer";
import { MessageList } from "@lqz/chat-ui/MessageList";
import { useState } from "react";
import { useChat } from "#/lib/chat/useChat";
import { useSupportName } from "#/lib/chat/useSupportName";
import { useSite } from "#/lib/cms/useSite";
import { ChatDetails } from "./ChatDetails";
import { ChatHeader } from "./ChatHeader";
import { ChatOffline, ChatSkeleton } from "./ChatStates";

const supportAvatar = () => <SupportAvatar className="size-8" />;
/** The API sends agents' messages under SUPPORT_NAME, never the agent's own name. */
const agentLabel = (m: { sender: { name: string } }, ours: boolean) =>
	ours ? null : m.sender.name;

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
	const supportName = useSupportName();
	const chat = useChat(user, conversationId);
	const [detailsOpen, setDetailsOpen] = useState(false);

	if (chat.thread.isPending) return <ChatSkeleton />;
	if (chat.thread.isError) {
		return (
			<ChatOffline
				onRetry={() => void chat.thread.refetch()}
				retrying={chat.thread.isFetching}
			/>
		);
	}

	const details = (
		<ChatDetails
			supportName={supportName}
			user={user}
			connection={chat.connection.state}
			hasConnected={chat.connection.hasConnected}
			agentsOnline={chat.agentsOnline}
			permission={chat.notifications.permission}
			onEnableNotifications={() => void chat.notifications.request()}
			soundOn={chat.sound.enabled}
			onToggleSound={() => chat.sound.setEnabled(!chat.sound.enabled)}
			onSignOut={onSignOut}
			signingOut={signingOut}
		/>
	);

	return (
		<div className="flex min-h-0 min-w-0 flex-1">
			<section
				aria-label={`Conversation with ${supportName}`}
				className="flex min-w-0 flex-1 flex-col"
			>
				<ChatHeader
					userId={user.id}
					supportName={supportName}
					connection={chat.connection.state}
					hasConnected={chat.connection.hasConnected}
					agentsOnline={chat.agentsOnline}
					detailsOpen={detailsOpen}
					onOpenDetails={() => setDetailsOpen(true)}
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
					label={`Message ${supportName}`}
					autoFocus
					onDraftChange={(hasText) => chat.typingSender.input(hasText)}
					onStopTyping={() => chat.typingSender.stop()}
					className="bg-bg"
				/>
			</section>

			<aside
				aria-label="Chat details"
				className="pane-scroll hidden w-[300px] shrink-0 overflow-y-auto border-l border-line bg-bg-2 xl:block"
			>
				{details}
			</aside>
			<Drawer
				open={detailsOpen}
				title="Chat details"
				onClose={() => setDetailsOpen(false)}
			>
				{details}
			</Drawer>
		</div>
	);
}

function EmptyThread() {
	const site = useSite();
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

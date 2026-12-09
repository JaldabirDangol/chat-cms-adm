/**
 * Chat (plan §7): the customer's one conversation with the team. Same reliability as the
 * website: messages go to the outbox first (stored on the phone, idempotent clientId),
 * appear at once, send in order and retry on reconnect or when the app returns; the
 * socket catches up with `after=` on every (re)connect.
 */
import { isApiError } from "@lqz/chat-core/api/client";
import type { User } from "@lqz/chat-core/api/schemas";
import { conversationQuery } from "@lqz/chat-core/chat/queries";
import { ChatThread, Composer } from "@lqz/mobile-kit/chat";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { ConnectionBanner, StateView } from "@lqz/mobile-kit/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { KeyboardAvoidingView, StyleSheet, Text, View } from "react-native";
import { useUser } from "../../auth/SessionProvider";
import { AttachmentTray } from "../../chat/AttachmentTray";
import { AttachSheet } from "../../chat/AttachSheet";
import { NoteButton } from "../../chat/NoteButton";
import { PayoutTagButton } from "../../chat/PayoutTagButton";
import { useAttachments } from "../../chat/useAttachments";
import { useCustomerChat } from "../../chat/useCustomerChat";
import { useSite } from "../../content/useContent";
import { chatStatusView } from "../../lib/chatStatus";
import { BrandBadge } from "../../ui/BrandBadge";
import { ScreenHeader } from "../../ui/ScreenHeader";

export default function ChatScreen() {
	const user = useUser();
	const conversation = useQuery(conversationQuery(user.id));
	const { site } = useSite();

	if (conversation.data) {
		return <ChatView user={user} conversationId={conversation.data.id} />;
	}
	return (
		<View style={styles.screen}>
			<ScreenHeader
				title={site?.name ?? "Chat"}
				leading={<BrandBadge size={36} />}
			/>
			{conversation.isError ? (
				<StateView
					kind="error"
					title={site?.chat.offline.heading ?? "Couldn’t load the chat"}
					message={
						site?.chat.offline.text ??
						(isApiError(conversation.error) && conversation.error.isUnavailable
							? "Couldn’t reach the chat service. Check your connection."
							: null)
					}
					onRetry={() => void conversation.refetch()}
				/>
			) : (
				<StateView kind="loading" title="Loading the chat" />
			)}
		</View>
	);
}

function ChatView({
	user,
	conversationId,
}: {
	user: User;
	conversationId: string;
}) {
	const chat = useCustomerChat(user, conversationId);
	const files = useAttachments();
	const { site } = useSite();
	const [sheet, setSheet] = useState(false);
	const status = chatStatusView(
		chat.connection.state,
		chat.connection.hasConnected,
		chat.agentsOnline,
	);
	const title = chat.supportName ?? site?.name ?? "Chat";

	const send = (body: string) => {
		const problem = chat.send(body, files.ready);
		if (!problem) files.clear();
		return problem;
	};

	return (
		<KeyboardAvoidingView
			style={styles.screen}
			behavior="padding"
			// The tab bar sits below this screen: the keyboard only overlaps the part above it.
			keyboardVerticalOffset={0}
		>
			<ScreenHeader
				title={title}
				subtitle={status.text}
				leading={
					<View>
						<BrandBadge size={36} />
						<View style={[styles.dot, dotStyle[status.tone]]} />
					</View>
				}
				trailing={
					<View style={styles.headerActions}>
						<PayoutTagButton userId={user.id} />
						<NoteButton userId={user.id} />
					</View>
				}
			/>
			<ConnectionBanner offline={chat.connection.state === "offline"} />
			{chat.thread.isError && chat.messages.length === 0 ? (
				<StateView
					kind="error"
					title={site?.chat.offline.heading ?? "Couldn’t load your messages"}
					message={site?.chat.offline.text ?? null}
					onRetry={() => void chat.thread.refetch()}
				/>
			) : chat.thread.isPending && chat.messages.length === 0 ? (
				<StateView kind="loading" title="Loading your messages" />
			) : (
				<ChatThread
					messages={chat.messages}
					myId={user.id}
					isOurs={chat.isMine}
					seenId={chat.seenId}
					typing={chat.typingNames}
					renderAvatar={() => <BrandBadge size={32} />}
					empty={<EmptyThread text={site?.chat.emptyThread ?? null} />}
					hasMore={chat.hasMore}
					loadingOlder={chat.loadingOlder}
					olderError={chat.olderError}
					onLoadOlder={() => void chat.loadOlder()}
					onRetry={chat.retry}
					onDiscard={chat.discard}
					onAtBottomChange={chat.setAtBottom}
				/>
			)}
			<AttachmentTray
				files={files.files}
				notice={files.notice}
				onRemove={files.remove}
				onRetry={files.retry}
			/>
			<Composer
				label={`Message ${title}`}
				onSend={send}
				onDraftChange={(hasText) => chat.typingSender.input(hasText)}
				onStopTyping={() => chat.typingSender.stop()}
				attachments={files.files.length}
				blocked={files.blocked}
				status={files.status}
				bottomInset={0}
				accessory={
					<PressableScale
						style={styles.attach}
						onPress={() => setSheet(true)}
						accessibilityRole="button"
						accessibilityLabel="Attach photos or files"
						hitSlop={4}
					>
						<Text style={styles.attachGlyph}>+</Text>
					</PressableScale>
				}
			/>
			<AttachSheet
				open={sheet}
				onClose={() => setSheet(false)}
				onPick={(source) => void files.pick(source)}
			/>
		</KeyboardAvoidingView>
	);
}

function EmptyThread({ text: line }: { text: string | null }) {
	return (
		<View style={styles.empty}>
			<BrandBadge size={88} />
			<Text style={text.label}>New conversation</Text>
			{line ? <Text style={[text.title, styles.emptyText]}>{line}</Text> : null}
		</View>
	);
}

const dotStyle = StyleSheet.create({
	online: { backgroundColor: color.success },
	away: { backgroundColor: color.ink2 },
	offline: { backgroundColor: color.error },
	connecting: { backgroundColor: color.warning },
});

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
	dot: {
		position: "absolute",
		right: -1,
		bottom: -1,
		width: 11,
		height: 11,
		borderRadius: 6,
		borderWidth: 2,
		borderColor: color.bg2,
	},
	attach: {
		width: MIN_TOUCH,
		height: MIN_TOUCH,
		borderRadius: radius.full,
		alignItems: "center",
		justifyContent: "center",
		borderWidth: 1,
		borderColor: color.lineStrong,
	},
	attachGlyph: { color: color.ink, fontSize: 24, lineHeight: 26 },
	empty: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		gap: space[3],
		padding: space[6],
	},
	emptyText: { textAlign: "center", maxWidth: 300 },
});

/**
 * Conversation (plan §7b), mirroring the web inbox's ConversationView: the shared thread
 * (customer on the left, every agent's messages on the right with the agent's name),
 * composer with attachments, typing both ways, read receipts, assignment, and the
 * customer panel (tap the name). Replies go through the one outbox in InboxProvider
 * (stored on the phone, idempotent clientId, retried on reconnect).
 */
import { isApiError } from "@lqz/chat-core/api/client";
import {
	agentMessages,
	assignConversation,
	markAgentRead,
} from "@lqz/chat-core/api/endpoints";
import type { Conversation, Message } from "@lqz/chat-core/api/schemas";
import { threadView } from "@lqz/chat-core/chat/outbox";
import { seenMessageId } from "@lqz/chat-core/chat/receipts";
import { useMarkRead } from "@lqz/chat-core/chat/useMarkRead";
import { useThread } from "@lqz/chat-core/chat/useThread";
import { useTypingSender } from "@lqz/chat-core/chat/useTyping";
import { useHaptics } from "@lqz/mobile-kit";
import { Avatar, ChatThread, Composer } from "@lqz/mobile-kit/chat";
import { PressableScale } from "@lqz/mobile-kit/motion";
import {
	color,
	MIN_TOUCH,
	radius,
	space,
	text,
	withAlpha,
} from "@lqz/mobile-kit/theme";
import { ConnectionBanner, StateView } from "@lqz/mobile-kit/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AttachmentTray } from "../../../chat/AttachmentTray";
import { AttachSheet } from "../../../chat/AttachSheet";
import { useAppActive } from "../../../chat/useAppActive";
import { useAttachments } from "../../../chat/useAttachments";
import { AssignSheet } from "../../../inbox/AssignSheet";
import {
	applyConversation,
	findInLists,
	patchConversation,
	setOpenConversation,
} from "../../../inbox/inboxCache";
import { useCustomerOnline, useInbox } from "../../../inbox/InboxProvider";
import {
	conversationQuery,
	customerQuery,
	inboxKeys,
} from "../../../inbox/inboxQueries";

const isAgentMessage = (m: Message) => m.sender.role === "agent";

export default function ConversationScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const { user } = useInbox();
	const qc = useQueryClient();
	const conversation = useQuery({
		...conversationQuery(user.id, id),
		// Open instantly from the list row; refresh in the background.
		initialData: () => findInLists(qc, user.id, id),
		initialDataUpdatedAt: 0,
	});

	// The Unread view keeps the open conversation listed (inboxCache.ts).
	useFocusEffect(
		useCallback(() => {
			setOpenConversation(id);
			return () => setOpenConversation(null);
		}, [id]),
	);

	if (conversation.data) return <Thread conversation={conversation.data} />;
	const notFound =
		isApiError(conversation.error) && conversation.error.status === 404;
	return (
		<View style={styles.screen}>
			<Header title="Conversation" />
			{conversation.isPending ? (
				<StateView kind="loading" title="Loading the conversation" />
			) : (
				<StateView
					kind="error"
					title={
						notFound
							? "Conversation not found"
							: "Couldn’t open this conversation"
					}
					message={
						notFound
							? "It may have been removed."
							: "The server didn’t answer. Check your connection."
					}
					onRetry={notFound ? undefined : () => void conversation.refetch()}
				/>
			)}
		</View>
	);
}

function Thread({ conversation }: { conversation: Conversation }) {
	const { user, realtime, typing, outbox, onReconnect } = useInbox();
	const qc = useQueryClient();
	const router = useRouter();
	const haptics = useHaptics();
	const id = conversation.id;
	const uid = user.id;
	const c = conversation.customer;
	const online = useCustomerOnline(c.id);
	const files = useAttachments();
	const [attachOpen, setAttachOpen] = useState(false);
	const [assignOpen, setAssignOpen] = useState(false);
	const [actionError, setActionError] = useState<string | null>(null);
	const api = useMemo(() => agentMessages(id), [id]);
	const { reconcile } = outbox;

	const thread = useThread({
		queryKey: inboxKeys.thread(uid, id),
		api,
		onIngest: (incoming) => reconcile(incoming),
	});
	const { catchUpNow } = thread;
	useEffect(
		() => onReconnect(() => void catchUpNow()),
		[onReconnect, catchUpNow],
	);

	const assign = useMutation({
		mutationFn: (agentId: string | null) => assignConversation(id, agentId),
		onSuccess: (next) => {
			setActionError(null);
			setAssignOpen(false);
			haptics.play("commit");
			applyConversation(qc, uid, next);
			void qc.invalidateQueries({ queryKey: inboxKeys.counts(uid) });
		},
		onError: (e) => {
			haptics.play("error");
			setActionError(
				isApiError(e) && !e.isUnavailable
					? e.message
					: "Couldn’t reach the server. Try again.",
			);
		},
	});

	// --- Typing ---------------------------------------------------------------
	const sendFrame = realtime.send;
	const typingSender = useTypingSender(
		useCallback(
			(isTyping: boolean) =>
				void sendFrame({ type: "typing", conversationId: id, isTyping }),
			[sendFrame, id],
		),
	);
	const typists = typing.inConversation(id, uid);
	const customerTyping = typists.some((t) => t.role === "customer");

	const send = (body: string) => {
		typingSender.stop();
		const problem = outbox.enqueue(body, id, files.ready);
		if (!problem) files.clear();
		return problem;
	};

	// --- Read receipts ----------------------------------------------------------
	const active = useAppActive();
	const [atBottom, setAtBottom] = useState(true);
	useMarkRead({
		conversationId: id,
		messages: thread.confirmed,
		isOurs: isAgentMessage,
		serverMarker: conversation.agentLastReadMessageId,
		active: active && atBottom && thread.thread.isSuccess,
		post: (messageId) => markAgentRead(id, messageId),
		onMarked: (messageId) => {
			patchConversation(qc, uid, id, (x) => ({
				...x,
				agentLastReadMessageId: messageId,
				unreadCount: 0,
			}));
			void qc.invalidateQueries({ queryKey: inboxKeys.counts(uid) });
		},
	});
	const seenId = useMemo(
		() =>
			seenMessageId(
				thread.confirmed,
				isAgentMessage,
				conversation.customerLastReadMessageId,
			),
		[thread.confirmed, conversation.customerLastReadMessageId],
	);
	const messages = useMemo(
		() => threadView(thread.confirmed, outbox.outbox, user, id),
		[thread.confirmed, outbox.outbox, user, id],
	);
	const groupLabel = useCallback(
		(m: Message, ours: boolean) =>
			ours && m.sender.id !== uid ? m.sender.name : null,
		[uid],
	);

	const profile = useQuery({
		...customerQuery(uid, c.id),
		enabled: c.scamAlert,
	});
	const assignee = conversation.assignedAgent;
	const status = customerTyping
		? "typing…"
		: online
			? "Online"
			: c.nickname
				? c.name
				: c.email;
	const openPanel = () =>
		router.push({ pathname: "/customer/[id]", params: { id } });

	return (
		<KeyboardAvoidingView style={styles.screen} behavior="padding">
			<Header
				title={c.nickname ?? c.name}
				scam={c.scamAlert}
				subtitle={status}
				subtitleTone={customerTyping ? "typing" : online ? "online" : "muted"}
				avatar={
					<View>
						<Avatar name={c.name} uri={c.avatarUrl} size={36} />
						{online ? <View style={styles.onlineDot} /> : null}
					</View>
				}
				onTitlePress={openPanel}
				trailing={
					<PressableScale
						onPress={() => setAssignOpen(true)}
						style={[styles.assign, !assignee && styles.assignEmpty]}
						accessibilityRole="button"
						accessibilityLabel={
							assignee
								? `Assigned to ${assignee.id === uid ? "you" : assignee.name}. Change`
								: "Unassigned. Assign"
						}
					>
						{assignee ? (
							<Avatar name={assignee.name} uri={assignee.avatarUrl} size={24} />
						) : null}
						<Text style={styles.assignText} numberOfLines={1}>
							{assignee
								? assignee.id === uid
									? "You"
									: (assignee.name.split(/\s+/)[0] ?? assignee.name)
								: "Assign"}
						</Text>
					</PressableScale>
				}
			/>
			<ConnectionBanner offline={realtime.state === "offline"} />
			{c.scamAlert ? (
				<PressableScale
					onPress={openPanel}
					style={styles.scamBanner}
					accessibilityRole="button"
					accessibilityHint="Opens the customer details"
				>
					<Text style={styles.scamTitle}>SCAM ALERT</Text>
					<Text style={styles.scamText} numberOfLines={2}>
						{profile.data?.notes.scamAlert?.reason ??
							"The team flagged this customer as a scammer. Check before you send anything."}
					</Text>
				</PressableScale>
			) : null}
			{actionError ? (
				<Text style={styles.actionError} accessibilityLiveRegion="polite">
					{actionError}
				</Text>
			) : null}
			{thread.thread.isError && messages.length === 0 ? (
				<StateView
					kind="error"
					title="Couldn’t load messages"
					message="The server didn’t answer."
					onRetry={() => void thread.thread.refetch()}
				/>
			) : thread.thread.isPending && messages.length === 0 ? (
				<StateView kind="loading" title="Loading messages" />
			) : (
				<ChatThread
					messages={messages}
					myId={uid}
					isOurs={isAgentMessage}
					seenId={seenId}
					typing={typists.map((t) => t.name)}
					groupLabel={groupLabel}
					startLabel="Start of the conversation"
					empty={
						<View style={styles.empty}>
							<Text style={text.label}>No messages yet</Text>
						</View>
					}
					hasMore={thread.hasMore}
					loadingOlder={thread.loadingOlder}
					olderError={thread.olderError}
					onLoadOlder={() => void thread.loadOlder()}
					onRetry={outbox.retry}
					onDiscard={outbox.discard}
					onAtBottomChange={setAtBottom}
				/>
			)}
			<AttachmentTray
				files={files.files}
				notice={files.notice}
				onRemove={files.remove}
				onRetry={files.retry}
			/>
			<ComposerBar
				name={c.name}
				onSend={send}
				onDraftChange={(hasText) => typingSender.input(hasText)}
				onStopTyping={() => typingSender.stop()}
				attachments={files.files.length}
				blocked={files.blocked}
				status={files.status}
				onAttach={() => setAttachOpen(true)}
			/>
			<AttachSheet
				open={attachOpen}
				onClose={() => setAttachOpen(false)}
				onPick={(source) => void files.pick(source)}
			/>
			<AssignSheet
				open={assignOpen}
				assigneeId={assignee?.id ?? null}
				busy={assign.isPending}
				onAssign={(agentId) => assign.mutate(agentId)}
				onClose={() => setAssignOpen(false)}
			/>
		</KeyboardAvoidingView>
	);
}

function ComposerBar({
	name,
	onAttach,
	...props
}: {
	name: string;
	onSend: (text: string) => string | null;
	onDraftChange: (hasText: boolean) => void;
	onStopTyping: () => void;
	attachments: number;
	blocked: boolean;
	status: string | null;
	onAttach: () => void;
}) {
	const insets = useSafeAreaInsets();
	return (
		<Composer
			{...props}
			label={`Reply to ${name}`}
			placeholder={`Reply to ${name.split(/\s+/)[0] ?? name}…`}
			bottomInset={insets.bottom}
			accessory={
				<PressableScale
					style={styles.attach}
					onPress={onAttach}
					accessibilityRole="button"
					accessibilityLabel="Attach photos or files"
					hitSlop={4}
				>
					<Text style={styles.attachGlyph}>+</Text>
				</PressableScale>
			}
		/>
	);
}

/** Top bar with back button; the title area opens the customer panel when tappable. */
function Header({
	title,
	subtitle,
	subtitleTone = "muted",
	scam = false,
	avatar,
	onTitlePress,
	trailing,
}: {
	title: string;
	subtitle?: string;
	subtitleTone?: "muted" | "online" | "typing";
	scam?: boolean;
	avatar?: React.ReactNode;
	onTitlePress?: () => void;
	trailing?: React.ReactNode;
}) {
	const insets = useSafeAreaInsets();
	const router = useRouter();
	return (
		<View style={[styles.header, { paddingTop: insets.top + space[1] }]}>
			<PressableScale
				onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
				style={styles.back}
				accessibilityRole="button"
				accessibilityLabel="Back to the inbox"
			>
				<Text style={styles.backGlyph}>‹</Text>
			</PressableScale>
			<PressableScale
				onPress={onTitlePress}
				disabled={!onTitlePress}
				style={styles.who}
				accessibilityRole="button"
				accessibilityLabel={`${title}${scam ? ", flagged as scammer" : ""}. Customer details`}
			>
				{avatar}
				<View style={styles.titles}>
					<View style={styles.titleLine}>
						<Text
							style={[styles.title, scam && styles.scamName]}
							numberOfLines={1}
							accessibilityRole="header"
						>
							{title}
						</Text>
						{scam ? <Text style={styles.scamBadge}>SCAM</Text> : null}
					</View>
					{subtitle ? (
						<Text
							style={[
								styles.subtitle,
								subtitleTone === "online" && { color: color.success },
								subtitleTone === "typing" && { color: color.accent2 },
							]}
							numberOfLines={1}
						>
							{subtitle}
						</Text>
					) : null}
				</View>
			</PressableScale>
			{trailing}
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	header: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[1],
		paddingRight: space[3],
		paddingBottom: space[2],
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
		backgroundColor: color.bg2,
	},
	back: {
		width: MIN_TOUCH,
		height: MIN_TOUCH,
		alignItems: "center",
		justifyContent: "center",
	},
	backGlyph: { color: color.ink, fontSize: 32, lineHeight: 34 },
	who: {
		flex: 1,
		minWidth: 0,
		minHeight: MIN_TOUCH,
		flexDirection: "row",
		alignItems: "center",
		gap: space[2],
	},
	titles: { flex: 1, minWidth: 0 },
	titleLine: { flexDirection: "row", alignItems: "center", gap: space[1] },
	title: { ...text.title, fontSize: 17, lineHeight: 22, flexShrink: 1 },
	subtitle: { ...text.caption, fontSize: 12, lineHeight: 16 },
	scamName: { color: color.error },
	scamBadge: {
		...text.caption,
		fontSize: 10,
		color: color.error,
		paddingHorizontal: 4,
		borderRadius: radius.sm,
		borderWidth: 1,
		borderColor: withAlpha(color.error, 0.5),
	},
	onlineDot: {
		position: "absolute",
		right: -1,
		bottom: -1,
		width: 11,
		height: 11,
		borderRadius: 6,
		backgroundColor: color.success,
		borderWidth: 2,
		borderColor: color.bg2,
	},
	assign: {
		minHeight: 36,
		maxWidth: 120,
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		paddingLeft: 4,
		paddingRight: space[3],
		borderRadius: radius.full,
		borderWidth: 1,
		borderColor: color.lineStrong,
	},
	assignEmpty: {
		paddingLeft: space[3],
		borderColor: color.accent,
	},
	assignText: { ...text.body, fontSize: 13 },
	scamBanner: {
		paddingHorizontal: space[4],
		paddingVertical: space[2],
		gap: 2,
		backgroundColor: withAlpha(color.error, 0.12),
		borderBottomWidth: 1,
		borderBottomColor: withAlpha(color.error, 0.4),
	},
	scamTitle: { ...text.label, color: color.error },
	scamText: { ...text.body, fontSize: 13 },
	actionError: {
		...text.body,
		fontSize: 13,
		color: color.error,
		paddingHorizontal: space[4],
		paddingVertical: space[2],
	},
	empty: { flex: 1, alignItems: "center", justifyContent: "center" },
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
});

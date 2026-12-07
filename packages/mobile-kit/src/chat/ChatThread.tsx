import { LegendList, type LegendListRef } from "@legendapp/list/react-native";
import type { Attachment, Message } from "@lqz/chat-core/api/schemas";
import type { ThreadMessage } from "@lqz/chat-core/chat/outbox";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	ActivityIndicator,
	Image,
	type ImageSourcePropType,
	type NativeScrollEvent,
	type NativeSyntheticEvent,
	StyleSheet,
	Text,
	View,
} from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { PressableScale } from "../motion/PressableScale";
import { useEntrance } from "../motion/useEntrance";
import { useHaptics } from "../provider";
import { color, MIN_TOUCH, space, text } from "../theme/tokens";
import { PhotoPager } from "../ui/PhotoPager";
import { Avatar } from "./Avatar";
import { attachmentSource } from "./attachments";
import { ThreadRowView } from "./MessageRow";
import { type ThreadRow, threadRows } from "./rows";
import { TypingDots } from "./TypingDots";

/** Within this distance of the end the reader counts as "at the latest" (as on web). */
const NEAR_END_PX = 120;
/** Stricter "at the bottom" for read receipts. */
const AT_END_PX = 48;
/** New "Seen" marks pop only once the thread has been open this long. */
const SETTLE_MS = 1000;

export type ChatThreadProps = {
	messages: readonly ThreadMessage[];
	/** The viewer: their own new messages always scroll into view. */
	myId: string;
	/** Which messages sit on "our" (right) side. Customer: mine; team: every agent's. */
	isOurs: (m: Message) => boolean;
	/** Our message the other side has read (chat-core `seenMessageId`). */
	seenId?: string | null;
	/** Names of people on the other side who are typing. */
	typing?: readonly string[];
	/** Avatar beside the other side's groups (default: photo or initial). */
	renderAvatar?: (m: Message) => ReactNode;
	/** Small label above a group (e.g. agent names in the team app), or null. */
	groupLabel?: (m: Message, mine: boolean) => string | null;
	/** Shown instead of the list when there are no messages. */
	empty?: ReactNode;
	/** Label above fully loaded history. */
	startLabel?: string;
	hasMore?: boolean;
	loadingOlder?: boolean;
	olderError?: boolean;
	onLoadOlder?: () => void;
	onRetry: (clientId: string) => void;
	onDiscard: (clientId: string) => void;
	/** Whether the reader is at the bottom (drives read receipts). */
	onAtBottomChange?: (atBottom: boolean) => void;
	/** Image source for an attachment (default: API address + bearer header). */
	imageSource?: (a: Attachment) => ImageSourcePropType;
};

const defaultAvatar = (m: Message) => (
	<Avatar name={m.sender.name} uri={m.sender.avatarUrl} />
);

/**
 * The chat thread both apps use (customer: the team on the left; team app: the customer
 * on the left). Not inverted: Legend List aligns short threads to the bottom, starts at
 * the end, follows new messages while the reader is at the end, and keeps the reading
 * position when older history is prepended. Mirrors packages/chat-ui/src/MessageList.tsx.
 */
export function ChatThread({
	messages,
	myId,
	isOurs,
	seenId = null,
	typing = [],
	renderAvatar = defaultAvatar,
	groupLabel,
	empty,
	startLabel = "Start of your conversation",
	hasMore = false,
	loadingOlder = false,
	olderError = false,
	onLoadOlder,
	onRetry,
	onDiscard,
	onAtBottomChange,
	imageSource = attachmentSource,
}: ChatThreadProps) {
	const list = useRef<LegendListRef>(null);
	const reduced = useReducedMotion();
	const haptics = useHaptics();
	const [openedAt] = useState(() => Date.now());
	const [settled, setSettled] = useState(false);
	const [openImage, setOpenImage] = useState<{
		images: readonly Attachment[];
		id: string;
	} | null>(null);
	useEffect(() => {
		const t = setTimeout(() => setSettled(true), SETTLE_MS);
		return () => clearTimeout(t);
	}, []);

	const rows = useMemo(
		() => threadRows(messages, { isOurs, seenId, groupLabel, openedAt }),
		[messages, isOurs, seenId, groupLabel, openedAt],
	);

	// Scroll state, kept in refs (no re-render per scroll frame); the pill is state.
	const nearEnd = useRef(true);
	const atEnd = useRef<boolean | null>(null);
	const [farFromEnd, setFarFromEnd] = useState(false);
	const [unseen, setUnseen] = useState(0);

	const onScroll = useCallback(
		(e: NativeSyntheticEvent<NativeScrollEvent>) => {
			const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
			const fromEnd =
				contentSize.height - layoutMeasurement.height - contentOffset.y;
			nearEnd.current = fromEnd < NEAR_END_PX;
			if (nearEnd.current) setUnseen(0);
			setFarFromEnd(fromEnd > layoutMeasurement.height);
			const now = fromEnd < AT_END_PX;
			if (now !== atEnd.current) {
				atEnd.current = now;
				onAtBottomChange?.(now);
			}
		},
		[onAtBottomChange],
	);

	// A new last message: ours always scrolls into view; theirs counts toward the pill
	// when the reader is up in the history (no jump under their finger).
	const last = messages[messages.length - 1];
	const lastKey = last ? (last.clientId ?? last.id) : undefined;
	const prevLast = useRef(lastKey);
	useEffect(() => {
		if (lastKey === prevLast.current) return;
		const hadMessages = prevLast.current !== undefined;
		prevLast.current = lastKey;
		if (!last || !hadMessages) return;
		if (last.sender.id === myId) {
			list.current?.scrollToEnd({ animated: !reduced });
			setUnseen(0);
		} else if (!nearEnd.current) {
			setUnseen((n) => n + 1);
		}
	}, [lastKey, last, myId, reduced]);

	const jumpToLatest = () => {
		haptics.play("select");
		setUnseen(0);
		list.current?.scrollToEnd({ animated: !reduced });
	};

	const loadOlder = () => {
		if (hasMore && !loadingOlder && !olderError) onLoadOlder?.();
	};

	if (messages.length === 0) {
		return (
			<View style={styles.fill}>
				<View style={styles.empty}>{empty}</View>
				<View style={styles.typingAlone}>
					<TypingDots names={typing} />
				</View>
			</View>
		);
	}

	return (
		<View style={styles.fill}>
			<LegendList<ThreadRow>
				ref={list}
				data={rows}
				extraData={settled}
				keyExtractor={(row) => row.key}
				getItemType={(row) => row.type}
				// Rows keep state of their own (entrance, shake): never reuse one for another.
				recycleItems={false}
				renderItem={({ item }) => (
					<ThreadRowView
						row={item}
						renderAvatar={renderAvatar}
						imageSource={imageSource}
						onOpenImage={(images, a) => setOpenImage({ images, id: a.id })}
						onRetry={onRetry}
						onDiscard={onDiscard}
						settled={settled}
					/>
				)}
				estimatedItemSize={56}
				alignItemsAtEnd
				initialScrollAtEnd
				maintainScrollAtEnd
				maintainVisibleContentPosition
				onStartReached={loadOlder}
				onStartReachedThreshold={0.5}
				onScroll={onScroll}
				scrollEventThrottle={32}
				keyboardDismissMode="interactive"
				keyboardShouldPersistTaps="handled"
				contentContainerStyle={styles.content}
				accessibilityLabel="Messages"
				ListHeaderComponent={
					<HistoryHeader
						hasMore={hasMore}
						loadingOlder={loadingOlder}
						olderError={olderError}
						startLabel={startLabel}
						onLoadOlder={() => onLoadOlder?.()}
					/>
				}
				ListFooterComponent={<TypingDots names={typing} />}
			/>
			{(unseen > 0 || farFromEnd) && (
				<JumpPill count={unseen} onPress={jumpToLatest} />
			)}
			<PhotoPager
				photos={openImage?.images ?? []}
				openId={openImage?.id ?? null}
				onClose={() => setOpenImage(null)}
				renderPhoto={(a) => (
					<Image
						source={imageSource(a)}
						style={styles.photo}
						resizeMode="contain"
						accessible
						accessibilityRole="image"
						accessibilityLabel={`Image ${a.name}`}
					/>
				)}
			/>
		</View>
	);
}

function HistoryHeader({
	hasMore,
	loadingOlder,
	olderError,
	startLabel,
	onLoadOlder,
}: {
	hasMore: boolean;
	loadingOlder: boolean;
	olderError: boolean;
	startLabel: string;
	onLoadOlder: () => void;
}) {
	if (!hasMore) {
		return <Text style={styles.start}>{startLabel}</Text>;
	}
	if (loadingOlder) {
		return (
			<View style={styles.header} accessibilityLabel="Loading earlier messages">
				<ActivityIndicator color={color.ink2} />
			</View>
		);
	}
	return (
		<View style={styles.header}>
			<PressableScale
				style={styles.headerButton}
				accessibilityRole="button"
				onPress={onLoadOlder}
			>
				<Text style={text.label}>
					{olderError ? "Couldn’t load — try again" : "Load earlier messages"}
				</Text>
			</PressableScale>
		</View>
	);
}

function JumpPill({ count, onPress }: { count: number; onPress: () => void }) {
	const enter = useEntrance("nudge", true);
	const label = count > 0 ? `${count} new` : "Latest";
	return (
		<Animated.View style={[styles.pillWrap, enter]} pointerEvents="box-none">
			<PressableScale
				style={styles.pill}
				accessibilityRole="button"
				accessibilityLabel={
					count > 0
						? `${count} new ${count === 1 ? "message" : "messages"}, scroll to latest`
						: "Scroll to latest message"
				}
				onPress={onPress}
			>
				<Text style={[text.bodyStrong, styles.pillText]}>↓ {label}</Text>
			</PressableScale>
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	photo: { flex: 1, width: "100%" },
	fill: { flex: 1 },
	content: { paddingHorizontal: space[3], paddingVertical: space[4] },
	empty: { flex: 1 },
	typingAlone: { paddingHorizontal: space[3], paddingBottom: space[3] },
	start: { ...text.label, textAlign: "center", marginBottom: space[3] },
	header: {
		alignItems: "center",
		justifyContent: "center",
		minHeight: MIN_TOUCH,
		marginBottom: space[2],
	},
	headerButton: {
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[3],
		justifyContent: "center",
	},
	pillWrap: {
		position: "absolute",
		bottom: space[3],
		left: 0,
		right: 0,
		alignItems: "center",
	},
	pill: {
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[4],
		borderRadius: 999,
		justifyContent: "center",
		backgroundColor: color.surface,
		borderWidth: 1,
		borderColor: color.lineStrong,
		shadowColor: "#000",
		shadowOpacity: 0.4,
		shadowRadius: 12,
		shadowOffset: { width: 0, height: 6 },
		elevation: 6,
	},
	pillText: { fontSize: 14 },
});

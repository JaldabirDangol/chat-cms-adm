import type { Attachment, Message } from "@lqz/chat-core/api/schemas";
import { type ReactNode, useEffect, useRef } from "react";
import {
	Image,
	type ImageSourcePropType,
	StyleSheet,
	Text,
	View,
	type ViewStyle,
} from "react-native";
import Animated, {
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSequence,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { PressableScale } from "../motion/PressableScale";
import { pop, shakeSequence, springConfig } from "../motion/presets";
import { useEntrance } from "../motion/useEntrance";
import { useHaptics } from "../provider";
import { color, MIN_TOUCH, space, text, withAlpha } from "../theme/tokens";
import { fitImage, formatBytes } from "./attachments";
import { type BubblePosition, localStatusText, type ThreadRow } from "./rows";

export type RowRenderers = {
	renderAvatar: (m: Message) => ReactNode;
	imageSource: (a: Attachment) => ImageSourcePropType;
	onRetry: (clientId: string) => void;
	onDiscard: (clientId: string) => void;
	/** The thread has been open a moment: new "Seen" marks pop, initial ones don't. */
	settled: boolean;
};

const BUBBLE_RADIUS = 18;
const TIGHT_RADIUS = 4;
const AVATAR = 32;

/** Tighten the corners on the side where bubbles of one group touch (as on web). */
function corners(mine: boolean, pos: BubblePosition): ViewStyle {
	if (pos === "single") return {};
	const top = mine ? "borderTopRightRadius" : "borderTopLeftRadius";
	const bottom = mine ? "borderBottomRightRadius" : "borderBottomLeftRadius";
	if (pos === "first") return { [bottom]: TIGHT_RADIUS };
	if (pos === "last") return { [top]: TIGHT_RADIUS };
	return { [top]: TIGHT_RADIUS, [bottom]: TIGHT_RADIUS };
}

export function ThreadRowView({
	row,
	...r
}: { row: ThreadRow } & RowRenderers) {
	switch (row.type) {
		case "day":
			return (
				<View style={styles.day} accessibilityRole="header">
					<View style={styles.rule} />
					<Text style={styles.dayLabel}>{row.label}</Text>
					<View style={styles.rule} />
				</View>
			);
		case "label":
			return (
				<Text
					style={[
						styles.groupLabel,
						row.mine ? styles.alignEnd : styles.labelOther,
					]}
				>
					{row.text}
				</Text>
			);
		case "footer":
			return (
				<View
					style={[
						styles.footer,
						row.mine ? styles.footerMine : styles.footerOther,
					]}
				>
					<Text style={text.caption}>{row.time}</Text>
					{row.seen && <SeenMark pop={r.settled} />}
				</View>
			);
		case "message":
			return <MessageBubble row={row} {...r} />;
	}
}

function MessageBubble({
	row,
	renderAvatar,
	imageSource,
	onRetry,
	onDiscard,
	settled,
}: { row: Extract<ThreadRow, { type: "message" }> } & RowRenderers) {
	const { message: m, mine, position } = row;
	const status = m.local?.status;
	const failed = status === "failed";
	const pending = status === "pending";
	const enter = useEntrance(mine ? "send" : "incoming", row.animate);
	const shake = useShake(failed);
	const statusText = localStatusText(m);

	return (
		<View
			style={[styles.row, mine ? styles.rowMine : styles.rowOther]}
			accessible={false}
		>
			{!mine && (
				<View style={styles.avatarSlot}>
					{row.avatar ? renderAvatar(m) : null}
				</View>
			)}
			<Animated.View
				style={[
					styles.stack,
					mine ? styles.alignEnd : styles.alignStart,
					enter,
				]}
			>
				<Animated.View
					style={[
						mine ? styles.alignEnd : styles.alignStart,
						shake,
						pending && styles.pending,
					]}
				>
					{m.attachments.length > 0 && (
						<Attachments
							items={m.attachments}
							mine={mine}
							imageSource={imageSource}
						/>
					)}
					{m.body.length > 0 && (
						<View
							style={[
								styles.bubble,
								mine
									? failed
										? styles.bubbleFailed
										: styles.bubbleMine
									: styles.bubbleOther,
								corners(mine, position),
								m.attachments.length > 0 && styles.afterAttachments,
							]}
						>
							<Text style={styles.body} selectable>
								{m.body}
							</Text>
						</View>
					)}
				</Animated.View>
				{row.seen && (
					<View style={styles.under}>
						<SeenMark pop={settled} />
					</View>
				)}
				{statusText && (
					<Text
						style={[styles.under, text.caption, failed && styles.errorText]}
						accessibilityLiveRegion={failed ? "assertive" : "polite"}
					>
						{statusText}
					</Text>
				)}
				{failed && m.clientId && (
					<View style={styles.actions}>
						<PressableScale
							style={styles.action}
							accessibilityRole="button"
							accessibilityLabel="Retry sending"
							onPress={() => m.clientId && onRetry(m.clientId)}
						>
							<Text style={[text.bodyStrong, styles.actionText]}>Retry</Text>
						</PressableScale>
						<PressableScale
							style={styles.action}
							accessibilityRole="button"
							accessibilityLabel="Delete unsent message"
							onPress={() => m.clientId && onDiscard(m.clientId)}
						>
							<Text style={[text.body, styles.actionMuted]}>Delete</Text>
						</PressableScale>
					</View>
				)}
			</Animated.View>
		</View>
	);
}

/** Two 6 px shakes + the error haptic when a message turns failed (not on mount). */
function useShake(failed: boolean) {
	const x = useSharedValue(0);
	const reduced = useReducedMotion();
	const haptics = useHaptics();
	const was = useRef(failed);
	useEffect(() => {
		if (failed && !was.current) {
			haptics.play("sendFailed");
			const { offsets, stepMs } = shakeSequence(reduced);
			if (offsets.length > 0) {
				x.value = withSequence(
					...offsets.map((o) => withTiming(o, { duration: stepMs })),
				);
			}
		}
		was.current = failed;
	}, [failed, reduced, haptics, x]);
	return useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
}

/** "✓✓ Seen" in queen magenta; pops (1.15 → 1) when it appears while the thread is open. */
function SeenMark({ pop: animate }: { pop: boolean }) {
	const scale = useSharedValue(animate ? pop.peak : 1);
	const reduced = useReducedMotion();
	useEffect(() => {
		if (animate && !reduced) {
			scale.value = withSpring(1, springConfig(pop.spring));
		} else {
			scale.value = 1;
		}
	}, [animate, reduced, scale]);
	const style = useAnimatedStyle(() => ({
		transform: [{ scale: scale.value }],
	}));
	return (
		<Animated.Text
			style={[text.caption, styles.seen, style]}
			accessibilityLabel="Seen"
		>
			✓✓ Seen
		</Animated.Text>
	);
}

/** Images inline, other files as cards (opening them comes with the app screens). */
function Attachments({
	items,
	mine,
	imageSource,
}: {
	items: readonly Attachment[];
	mine: boolean;
	imageSource: (a: Attachment) => ImageSourcePropType;
}) {
	const images = items.filter((a) => a.kind === "image");
	const files = items.filter((a) => a.kind !== "image");
	return (
		<View
			style={[styles.attachments, mine ? styles.alignEnd : styles.alignStart]}
		>
			{images.length > 0 && (
				<View style={[styles.images, mine && styles.imagesMine]}>
					{images.map((a) => {
						const box = fitImage(
							a.width,
							a.height,
							images.length > 1 ? 150 : 260,
						) ?? { width: 200, height: 200 };
						return (
							<Image
								key={a.id}
								source={imageSource(a)}
								style={[styles.image, box]}
								accessibilityLabel={`Image ${a.name}`}
								resizeMode="cover"
							/>
						);
					})}
				</View>
			)}
			{files.map((a) => (
				<View
					key={a.id}
					style={styles.file}
					accessible
					accessibilityLabel={`File ${a.name}, ${formatBytes(a.size)}`}
				>
					<View style={styles.fileIcon}>
						<View style={styles.fileGlyph} />
					</View>
					<View style={styles.fileText}>
						<Text style={[text.body, styles.fileName]} numberOfLines={1}>
							{a.name}
						</Text>
						<Text style={text.caption}>{formatBytes(a.size)}</Text>
					</View>
				</View>
			))}
		</View>
	);
}

const styles = StyleSheet.create({
	day: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		paddingVertical: space[3],
	},
	rule: {
		flex: 1,
		height: StyleSheet.hairlineWidth,
		backgroundColor: color.line,
	},
	dayLabel: { ...text.label, fontSize: 11 },
	groupLabel: { ...text.caption, marginTop: space[3], marginBottom: space[1] },
	labelOther: { marginLeft: AVATAR + space[2] + space[1] },
	footer: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[2],
		marginTop: space[1],
		marginBottom: space[3],
	},
	footerMine: { justifyContent: "flex-end", marginRight: space[1] },
	footerOther: { marginLeft: AVATAR + space[2] + space[1] },
	row: { flexDirection: "row", alignItems: "flex-end", marginTop: 2 },
	rowMine: { justifyContent: "flex-end", paddingLeft: space[10] },
	rowOther: { paddingRight: space[10] },
	avatarSlot: { width: AVATAR, marginRight: space[2] },
	stack: { flexShrink: 1, minWidth: 0 },
	alignEnd: { alignItems: "flex-end", alignSelf: "flex-end" },
	alignStart: { alignItems: "flex-start" },
	pending: { opacity: 0.7 },
	bubble: {
		borderRadius: BUBBLE_RADIUS,
		borderWidth: 1,
		paddingHorizontal: 14,
		paddingVertical: space[2],
		maxWidth: "100%",
	},
	bubbleMine: {
		backgroundColor: withAlpha(color.violet, 0.4),
		borderColor: withAlpha(color.violet, 0.7),
	},
	bubbleFailed: {
		backgroundColor: withAlpha(color.error, 0.1),
		borderColor: withAlpha(color.error, 0.5),
	},
	bubbleOther: { backgroundColor: color.surface, borderColor: color.line },
	afterAttachments: { marginTop: 2 },
	body: text.body,
	under: { marginTop: space[1], marginHorizontal: space[1] },
	errorText: { color: color.error },
	seen: { color: color.accent2 },
	actions: { flexDirection: "row", gap: space[1] },
	action: {
		minHeight: MIN_TOUCH,
		minWidth: MIN_TOUCH,
		paddingHorizontal: space[2],
		alignItems: "center",
		justifyContent: "center",
	},
	actionText: { fontSize: 13, color: color.ink },
	actionMuted: { fontSize: 13, color: color.ink2 },
	attachments: { gap: 2, maxWidth: "100%" },
	images: { flexDirection: "row", flexWrap: "wrap", gap: 2 },
	imagesMine: { justifyContent: "flex-end" },
	image: {
		borderRadius: 14,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: color.line,
		backgroundColor: color.bg2,
	},
	file: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		maxWidth: 288,
		borderRadius: 14,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.surface,
		paddingVertical: space[2],
		paddingLeft: space[2],
		paddingRight: space[3],
	},
	fileIcon: {
		width: 40,
		height: 40,
		borderRadius: 10,
		backgroundColor: color.bg2,
		alignItems: "center",
		justifyContent: "center",
	},
	fileGlyph: {
		width: 14,
		height: 18,
		borderRadius: 2,
		borderWidth: 1.5,
		borderColor: color.ink2,
	},
	fileText: { flexShrink: 1, minWidth: 0 },
	fileName: { fontSize: 14 },
});

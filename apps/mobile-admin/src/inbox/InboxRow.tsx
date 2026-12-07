/**
 * One inbox row with swipe actions (plan §8.3b): swipe right = "Assign to me" (gold),
 * swipe left = "Mark read" (violet). The action icon scales in with the drag and locks in
 * at the threshold (selection haptic); releasing past it commits (light impact) and the
 * row springs back showing the new state; releasing before it does nothing. A row whose
 * customer just wrote glows faintly gold, fading over 1.2 s.
 */
import type { Conversation } from "@lqz/chat-core/api/schemas";
import { useHaptics } from "@lqz/mobile-kit";
import { Avatar } from "@lqz/mobile-kit/chat";
import { springConfig } from "@lqz/mobile-kit/motion";
import { color, radius, space, text, withAlpha } from "@lqz/mobile-kit/theme";
import { memo, useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
	interpolate,
	type SharedValue,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSequence,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import {
	type RowView,
	type SwipeKind,
	swipeActions,
	swipeOutcome,
} from "../lib/inboxRow";

/** Drag distance that commits a swipe action. */
export const SWIPE_THRESHOLD = 88;
/** The row stops following the finger here. */
const SWIPE_MAX = 132;
const SETTLE = springConfig("snappy");

type Props = {
	conversation: Conversation;
	view: RowView;
	myId: string;
	online: boolean;
	/** Glow once (a new customer message arrived). */
	glow: boolean;
	onGlowShown: (id: string) => void;
	onOpen: (c: Conversation) => void;
	onAction: (kind: SwipeKind, c: Conversation) => void;
};

export const InboxRow = memo(function InboxRow({
	conversation: c,
	view: v,
	myId,
	online,
	glow,
	onGlowShown,
	onOpen,
	onAction,
}: Props) {
	const haptics = useHaptics();
	const allowed = swipeActions(c, myId);
	const reduced = useReducedMotion();
	const glowOpacity = useSharedValue(0);

	useEffect(() => {
		if (!glow) return;
		onGlowShown(c.id);
		glowOpacity.value = reduced
			? withSequence(
					withTiming(0.12, { duration: 0 }),
					withTiming(0, { duration: 600 }),
				)
			: withSequence(
					withTiming(0.16, { duration: 120 }),
					withTiming(0, { duration: 1200 }),
				);
	}, [glow, c.id, onGlowShown, glowOpacity, reduced]);

	const glowStyle = useAnimatedStyle(() => ({ opacity: glowOpacity.value }));

	const { assign: canAssign, markRead: canMarkRead } = allowed;
	const x = useSharedValue(0);
	const past = useSharedValue(false);
	const tick = () => haptics.play("threshold");
	const release = (distance: number) => {
		const kind = swipeOutcome(distance, SWIPE_THRESHOLD, allowed);
		if (!kind) return;
		haptics.play("commit");
		onAction(kind, c);
	};
	// Distance alone decides (no flick shortcut): before the threshold nothing happens.
	const pan = usePanGesture({
		enabled: canAssign || canMarkRead,
		activeOffsetX: [-16, 16],
		failOffsetY: [-12, 12],
		onUpdate: (e) => {
			"worklet";
			const min = canMarkRead ? -SWIPE_MAX : 0;
			const max = canAssign ? SWIPE_MAX : 0;
			x.value = Math.min(max, Math.max(min, e.translationX));
			const now = Math.abs(x.value) >= SWIPE_THRESHOLD;
			if (now && !past.value) scheduleOnRN(tick);
			past.value = now;
		},
		onDeactivate: (e) => {
			"worklet";
			if (!e.canceled) scheduleOnRN(release, x.value);
		},
		onFinalize: () => {
			"worklet";
			past.value = false;
			x.value = withSpring(0, SETTLE);
		},
	});
	const rowStyle = useAnimatedStyle(() => ({
		transform: [{ translateX: x.value }],
	}));

	return (
		<View style={styles.clip}>
			{canAssign ? <SwipeAction kind="assign" translation={x} /> : null}
			{canMarkRead ? <SwipeAction kind="markRead" translation={x} /> : null}
			<GestureDetector gesture={pan}>
				<Animated.View style={rowStyle}>
					<Pressable
						onPress={() => onOpen(c)}
						style={({ pressed }) => [styles.row, pressed && styles.pressed]}
						accessibilityRole="button"
						accessibilityLabel={v.label}
						accessibilityHint="Opens the conversation"
						accessibilityActions={[
							...(allowed.assign
								? [{ name: "assign", label: "Assign to me" }]
								: []),
							...(allowed.markRead
								? [{ name: "read", label: "Mark read" }]
								: []),
						]}
						onAccessibilityAction={(e) => {
							if (e.nativeEvent.actionName === "assign") onAction("assign", c);
							if (e.nativeEvent.actionName === "read") onAction("markRead", c);
						}}
					>
						<Animated.View
							pointerEvents="none"
							style={[StyleSheet.absoluteFill, styles.glow, glowStyle]}
						/>
						<View style={styles.avatar}>
							<Avatar
								name={c.customer.name}
								uri={c.customer.avatarUrl}
								size={44}
							/>
							{online ? <View style={styles.onlineDot} /> : null}
						</View>
						<View style={styles.main}>
							<View style={styles.line}>
								<Text
									style={[styles.name, v.scam && styles.scamName]}
									numberOfLines={1}
								>
									{v.title}
								</Text>
								{v.scam ? (
									<View style={styles.scamBadge}>
										<Text style={styles.scamText}>SCAM</Text>
									</View>
								) : null}
								<Text style={styles.time}>{v.time}</Text>
							</View>
							{v.subtitle ? (
								<Text style={styles.subtitle} numberOfLines={1}>
									{v.subtitle}
								</Text>
							) : null}
							<View style={styles.line}>
								<Text
									style={[
										styles.preview,
										v.unread > 0 && styles.previewUnread,
										v.preview === "typing…" && styles.typing,
									]}
									numberOfLines={1}
								>
									{v.preview || " "}
								</Text>
								{v.unread > 0 ? (
									<View style={styles.badge}>
										<Text style={styles.badgeText}>
											{v.unread > 99 ? "99+" : v.unread}
										</Text>
									</View>
								) : null}
							</View>
							<Text style={styles.assignee} numberOfLines={1}>
								{v.assignee ? `Assigned: ${v.assignee}` : "Unassigned"}
							</Text>
						</View>
					</Pressable>
				</Animated.View>
			</GestureDetector>
		</View>
	);
});

/** The action revealed under the row; its icon scales in and locks at the threshold. */
function SwipeAction({
	kind,
	translation,
}: {
	kind: SwipeKind;
	translation: SharedValue<number>;
}) {
	const assign = kind === "assign";
	// Only the side being revealed shows (both sit under the row).
	const sideStyle = useAnimatedStyle(() => ({
		opacity: (assign ? translation.value > 0 : translation.value < 0) ? 1 : 0,
	}));
	const iconStyle = useAnimatedStyle(() => {
		const d = Math.abs(translation.value);
		const past = d >= SWIPE_THRESHOLD;
		return {
			opacity: interpolate(d, [0, SWIPE_THRESHOLD * 0.5], [0, 1], "clamp"),
			transform: [
				{
					scale: past
						? 1.1
						: interpolate(d, [0, SWIPE_THRESHOLD], [0.6, 1], "clamp"),
				},
			],
		};
	});
	return (
		<Animated.View
			importantForAccessibility="no-hide-descendants"
			accessibilityElementsHidden
			style={[
				StyleSheet.absoluteFill,
				styles.action,
				sideStyle,
				assign ? styles.assignAction : styles.readAction,
				{ alignItems: assign ? "flex-start" : "flex-end" },
			]}
		>
			<Animated.View style={[styles.actionInner, iconStyle]}>
				<Text style={[styles.actionGlyph, assign && styles.onGold]}>
					{assign ? "✓" : "◉"}
				</Text>
				<Text style={[styles.actionText, assign && styles.onGold]}>
					{assign ? "Assign to me" : "Mark read"}
				</Text>
			</Animated.View>
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	row: {
		flexDirection: "row",
		gap: space[3],
		paddingHorizontal: space[4],
		paddingVertical: space[3],
		backgroundColor: color.bg,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
	},
	pressed: { backgroundColor: color.bg2 },
	glow: { backgroundColor: color.accent },
	main: { flex: 1, minWidth: 0, gap: 2 },
	line: { flexDirection: "row", alignItems: "center", gap: space[2] },
	name: { ...text.bodyStrong, flexShrink: 1 },
	scamName: { color: color.error },
	scamBadge: {
		paddingHorizontal: 5,
		paddingVertical: 1,
		borderRadius: radius.sm,
		backgroundColor: withAlpha(color.error, 0.16),
		borderWidth: 1,
		borderColor: withAlpha(color.error, 0.5),
	},
	scamText: {
		...text.caption,
		fontSize: 10,
		color: color.error,
		letterSpacing: 1,
	},
	time: { ...text.caption, marginLeft: "auto" },
	subtitle: { ...text.caption, fontSize: 12 },
	preview: { ...text.body, fontSize: 14, color: color.ink2, flex: 1 },
	previewUnread: { color: color.ink },
	typing: { color: color.accent2 },
	badge: {
		minWidth: 22,
		height: 22,
		paddingHorizontal: 6,
		borderRadius: 11,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: color.accent,
	},
	badgeText: { ...text.caption, color: color.bg, fontSize: 12 },
	assignee: { ...text.caption },
	// As tall as the picture, not the row, so the dot sits on it.
	avatar: { alignSelf: "flex-start" },
	onlineDot: {
		position: "absolute",
		right: 0,
		bottom: 0,
		width: 12,
		height: 12,
		borderRadius: 6,
		backgroundColor: color.success,
		borderWidth: 2,
		borderColor: color.bg,
	},
	clip: { overflow: "hidden" },
	action: { justifyContent: "center", paddingHorizontal: space[5] },
	assignAction: { backgroundColor: color.accent },
	readAction: { backgroundColor: color.violet },
	actionInner: { alignItems: "center", gap: 2 },
	actionGlyph: { color: color.ink, fontSize: 20, lineHeight: 24 },
	actionText: { ...text.caption, color: color.ink, fontSize: 12 },
	onGold: { color: color.bg },
});

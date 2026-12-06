import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withRepeat,
	withSequence,
	withTiming,
} from "react-native-reanimated";
import { TYPING_PERIOD_MS, typingDotDelay } from "../motion/presets";
import { useEntrance } from "../motion/useEntrance";
import { color, radius, space, text } from "../theme/tokens";
import { typingLabel } from "./rows";

function Dot({ index, still }: { index: number; still: boolean }) {
	const p = useSharedValue(0);
	useEffect(() => {
		if (still) return;
		const half = TYPING_PERIOD_MS / 4;
		const ease = Easing.inOut(Easing.quad);
		p.value = withDelay(
			typingDotDelay(index),
			withRepeat(
				withSequence(
					withTiming(1, { duration: half, easing: ease }),
					withTiming(0, { duration: half, easing: ease }),
					withTiming(0, { duration: TYPING_PERIOD_MS - 2 * half }),
				),
				-1,
			),
		);
	}, [index, still, p]);
	const style = useAnimatedStyle(() => ({
		opacity: still ? 0.7 : 0.4 + 0.6 * p.value,
		transform: [{ translateY: -3 * p.value }],
	}));
	return <Animated.View style={[styles.dot, style]} />;
}

/**
 * Three dots in a 1.2 s wave, with "Ann is typing…" under them. The only looping motion
 * in the apps; static under reduced motion.
 */
export function TypingDots({ names }: { names: readonly string[] }) {
	const reduced = useReducedMotion();
	const enter = useEntrance("incoming", true);
	if (names.length === 0) return null;
	const label = typingLabel(names);
	return (
		<Animated.View
			style={[styles.row, enter]}
			accessible
			accessibilityLiveRegion="polite"
			accessibilityLabel={label}
		>
			<View style={styles.bubble}>
				{[0, 1, 2].map((i) => (
					<Dot key={i} index={i} still={reduced} />
				))}
			</View>
			<Text style={styles.label}>{label}…</Text>
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	row: { alignItems: "flex-start", paddingTop: space[3] },
	bubble: {
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
		height: 36,
		paddingHorizontal: 14,
		borderRadius: radius.lg,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: color.line,
		backgroundColor: color.surface,
	},
	dot: {
		width: 6,
		height: 6,
		borderRadius: 3,
		backgroundColor: color.ink2,
	},
	label: { ...text.caption, marginTop: space[1], paddingHorizontal: space[1] },
});

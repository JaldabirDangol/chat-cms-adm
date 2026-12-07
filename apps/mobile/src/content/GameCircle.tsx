/**
 * A game as on the website's Rules & Games page: the picture in a circle with a dashed
 * gold ring that turns around it and a soft gold glow. The website plays this on hover; a
 * phone has no hover, so here it runs while the screen is in view, and pressing a game
 * zooms its picture. With reduced motion the ring and glow stand still.
 */
import { color, radius, space, text, withAlpha } from "@lqz/mobile-kit/theme";
import { Image } from "expo-image";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
	cancelAnimation,
	Easing,
	type SharedValue,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";
import type { Game } from "../lib/cms";

/** One turn of the ring (the website's 14 s). */
const TURN_MS = 14_000;
/** Glow pulses per turn: a whole number, so the loop has no jump. */
const PULSES = 4;
/** Space between the picture and its ring. */
const RING_GAP = 6;

/** One clock (0 → 1 per turn) for the whole grid; stops while the screen is hidden. */
export function useRingClock(running: boolean): SharedValue<number> {
	const clock = useSharedValue(0);
	const reduced = useReducedMotion();
	useEffect(() => {
		if (!running || reduced) return;
		clock.value = 0;
		clock.value = withRepeat(
			withTiming(1, { duration: TURN_MS, easing: Easing.linear }),
			-1,
		);
		return () => cancelAnimation(clock);
	}, [running, reduced, clock]);
	return clock;
}

export function GameCircle({
	game,
	index,
	size,
	clock,
}: {
	game: Game;
	index: number;
	size: number;
	clock: SharedValue<number>;
}) {
	const reduced = useReducedMotion();
	const zoom = useSharedValue(1);
	const picture = size - RING_GAP * 2;
	const ring = useAnimatedStyle(() => ({
		transform: [{ rotate: `${clock.value * 360}deg` }],
	}));
	// Neighbours glow a little after each other, so light wanders over the grid.
	const glow = useAnimatedStyle(() => ({
		opacity:
			0.6 + 0.4 * Math.sin(2 * Math.PI * (clock.value * PULSES - index / 6)),
	}));
	const pressed = useAnimatedStyle(() => ({
		transform: [{ scale: zoom.value }],
	}));
	const zoomTo = (to: number) => {
		if (!reduced) zoom.value = withTiming(to, { duration: 300 });
	};

	return (
		<Pressable
			style={[styles.game, { width: size }]}
			onPressIn={() => zoomTo(1.1)}
			onPressOut={() => zoomTo(1)}
			accessible
			accessibilityRole="text"
			accessibilityLabel={[game.name, game.summary].filter(Boolean).join(". ")}
		>
			<View style={{ width: size, height: size }}>
				<Animated.View style={[styles.circle, styles.glow, glow]} />
				<Animated.View style={[StyleSheet.absoluteFill, styles.ring, ring]} />
				<View style={[styles.circle, styles.picture]}>
					<Animated.View style={pressed}>
						<Image
							source={{ uri: game.image.url }}
							style={{ width: picture, height: picture }}
							contentFit="cover"
							transition={200}
						/>
					</Animated.View>
				</View>
			</View>
			<Text style={styles.name} numberOfLines={2}>
				{game.name}
			</Text>
			{game.summary ? (
				<Text style={[text.caption, styles.center]} numberOfLines={3}>
					{game.summary}
				</Text>
			) : null}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	game: { alignItems: "center", gap: space[2] },
	circle: {
		position: "absolute",
		top: RING_GAP,
		left: RING_GAP,
		right: RING_GAP,
		bottom: RING_GAP,
		borderRadius: radius.full,
	},
	glow: {
		backgroundColor: color.bg,
		boxShadow: `0 0 18px 3px ${withAlpha(color.accent, 0.55)}`,
	},
	ring: {
		borderRadius: radius.full,
		borderWidth: 1.5,
		borderStyle: "dashed",
		borderColor: color.accent,
	},
	picture: { overflow: "hidden", backgroundColor: color.surface },
	name: { ...text.bodyStrong, fontSize: 14, textAlign: "center" },
	center: { textAlign: "center" },
});

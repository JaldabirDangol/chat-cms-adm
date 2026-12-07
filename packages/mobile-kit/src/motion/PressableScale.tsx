import type { ReactNode } from "react";
import {
	Pressable,
	type PressableProps,
	type StyleProp,
	StyleSheet,
	type ViewStyle,
} from "react-native";
import Animated, {
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { press, springConfig } from "./presets";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, "style" | "children"> & {
	style?: StyleProp<ViewStyle>;
	children?: ReactNode;
	/** Scale while pressed (default 0.97). */
	scaleTo?: number;
};

/**
 * Press feedback on the UI thread: scale + slight dim on touch-down (`snappy` spring),
 * spring back on release or when the finger slides off. Reduced motion: dim only.
 */
export function PressableScale({
	style,
	children,
	scaleTo = press.scale,
	onPressIn,
	onPressOut,
	disabled,
	...rest
}: Props) {
	const pressed = useSharedValue(0);
	const reduced = useReducedMotion();
	// The animated style wins over `style`: start from its opacity (disabled buttons fade).
	const flat = StyleSheet.flatten(style)?.opacity;
	const base = typeof flat === "number" ? flat : 1;
	const animated = useAnimatedStyle(() => ({
		opacity: base * (1 - (1 - press.opacity) * pressed.value),
		transform: [{ scale: reduced ? 1 : 1 - (1 - scaleTo) * pressed.value }],
	}));
	const to = (v: number) =>
		reduced
			? withTiming(v, { duration: 100 })
			: withSpring(v, springConfig(press.spring));

	return (
		<AnimatedPressable
			{...rest}
			disabled={disabled}
			accessibilityState={{ disabled: Boolean(disabled) }}
			onPressIn={(e) => {
				pressed.value = to(1);
				onPressIn?.(e);
			}}
			onPressOut={(e) => {
				pressed.value = to(0);
				onPressOut?.(e);
			}}
			style={[style, animated]}
		>
			{children}
		</AnimatedPressable>
	);
}

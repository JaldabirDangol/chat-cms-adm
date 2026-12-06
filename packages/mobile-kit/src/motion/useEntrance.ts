import { useEffect, useState } from "react";
import {
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useMotionProfile } from "../provider";
import { bezier, type EntranceKind, entrance } from "./presets";

/**
 * Animated style for a one-time entrance on mount (opacity + transform only, UI thread).
 * With `enabled` false the element is simply there: history never animates.
 */
export function useEntrance(kind: EntranceKind, enabled: boolean) {
	const profile = useMotionProfile();
	const reduced = useReducedMotion();
	// Decided once, on mount: a re-render must not replay or cut the entrance.
	const [preset] = useState(() => entrance(kind, { profile, reduced }));
	const [animate] = useState(enabled);
	const progress = useSharedValue(animate ? 0 : 1);

	useEffect(() => {
		if (!animate) return;
		progress.value = withTiming(1, {
			duration: preset.duration,
			easing: Easing.bezier(...bezier(preset.easing)),
		});
	}, [animate, preset, progress]);

	const { from } = preset;
	return useAnimatedStyle(() => {
		const p = progress.value;
		return {
			opacity: from.opacity + (1 - from.opacity) * p,
			transform: [
				{ translateX: from.translateX * (1 - p) },
				{ translateY: from.translateY * (1 - p) },
				{ scale: from.scale + (1 - from.scale) * p },
			],
		};
	});
}

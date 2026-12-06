import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text } from "react-native";
import Animated from "react-native-reanimated";
import { BACK_ONLINE_MS, OFFLINE_BANNER_DELAY_MS } from "../motion/presets";
import { useEntrance } from "../motion/useEntrance";
import { color, space, text, withAlpha } from "../theme/tokens";

/**
 * Slim banner under the header (plan §8.3): appears after 2 s offline (debounced, no
 * flicker), turns into "Back online" for 1.2 s on reconnect, then goes away.
 */
export function ConnectionBanner({
	offline,
	offlineText = "You’re offline. Messages send when you’re back.",
}: {
	offline: boolean;
	offlineText?: string;
}) {
	const [phase, setPhase] = useState<"hidden" | "offline" | "back">("hidden");
	const shown = useRef(false);
	useEffect(() => {
		if (offline) {
			const t = setTimeout(() => {
				shown.current = true;
				setPhase("offline");
			}, OFFLINE_BANNER_DELAY_MS);
			return () => clearTimeout(t);
		}
		if (!shown.current) {
			setPhase("hidden");
			return;
		}
		shown.current = false;
		setPhase("back");
		const t = setTimeout(() => setPhase("hidden"), BACK_ONLINE_MS);
		return () => clearTimeout(t);
	}, [offline]);

	if (phase === "hidden") return null;
	return (
		<Bar
			key={phase}
			back={phase === "back"}
			label={phase === "back" ? "Back online" : offlineText}
		/>
	);
}

function Bar({ back, label }: { back: boolean; label: string }) {
	const enter = useEntrance("nudge", true);
	return (
		<Animated.View
			style={[styles.bar, back ? styles.back : styles.off, enter]}
			accessibilityLiveRegion="polite"
			accessibilityRole="alert"
		>
			<Text style={[text.caption, styles.text]}>{label}</Text>
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	bar: {
		paddingHorizontal: space[4],
		paddingVertical: space[2],
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	off: {
		backgroundColor: withAlpha(color.warning, 0.14),
		borderBottomColor: withAlpha(color.warning, 0.4),
	},
	back: {
		backgroundColor: withAlpha(color.success, 0.14),
		borderBottomColor: withAlpha(color.success, 0.4),
	},
	text: { color: color.ink, fontSize: 13, lineHeight: 18 },
});

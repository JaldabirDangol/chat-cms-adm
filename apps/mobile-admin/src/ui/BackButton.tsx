import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH } from "@lqz/mobile-kit/theme";
import { useRouter } from "expo-router";
import { StyleSheet, Text } from "react-native";

/** Back arrow of a pushed screen (goes to the inbox when opened from a link). */
export function BackButton({ label = "Back" }: { label?: string }) {
	const router = useRouter();
	return (
		<PressableScale
			onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
			style={styles.back}
			accessibilityRole="button"
			accessibilityLabel={label}
		>
			<Text style={styles.glyph}>‹</Text>
		</PressableScale>
	);
}

const styles = StyleSheet.create({
	back: {
		width: MIN_TOUCH,
		height: MIN_TOUCH,
		alignItems: "center",
		justifyContent: "center",
	},
	glyph: { color: color.ink, fontSize: 32, lineHeight: 34 },
});

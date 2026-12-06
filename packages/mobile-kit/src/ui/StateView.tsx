import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useEntrance } from "../motion/useEntrance";
import { color, space, text } from "../theme/tokens";
import { Button } from "./Button";

/**
 * Loading, error and empty states of a screen or section. Error states always offer a
 * retry; texts come from the caller (CMS copy or neutral UI copy).
 */
export function StateView({
	kind,
	title,
	message,
	onRetry,
	retryLabel = "Try again",
}: {
	kind: "loading" | "error" | "empty";
	title?: string;
	message?: string | null;
	onRetry?: () => void;
	retryLabel?: string;
}) {
	const enter = useEntrance("fade", true);
	if (kind === "loading") {
		return (
			<View style={styles.wrap} accessibilityLabel={title ?? "Loading"}>
				<ActivityIndicator color={color.ink2} size="large" />
			</View>
		);
	}
	return (
		<Animated.View
			style={[styles.wrap, enter]}
			accessibilityLiveRegion={kind === "error" ? "polite" : "none"}
		>
			{title ? (
				<Text style={[text.title, styles.center]} accessibilityRole="header">
					{title}
				</Text>
			) : null}
			{message ? (
				<Text style={[styles.message, styles.center]}>{message}</Text>
			) : null}
			{onRetry ? (
				<Button
					label={retryLabel}
					variant="secondary"
					onPress={onRetry}
					style={styles.retry}
				/>
			) : null}
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	wrap: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		padding: space[6],
		gap: space[3],
	},
	center: { textAlign: "center" },
	message: { ...text.body, color: color.ink2, maxWidth: 360 },
	retry: { marginTop: space[2] },
});

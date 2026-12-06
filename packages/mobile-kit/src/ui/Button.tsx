import type { ReactNode } from "react";
import {
	ActivityIndicator,
	type StyleProp,
	StyleSheet,
	Text,
	type ViewStyle,
} from "react-native";
import { PressableScale } from "../motion/PressableScale";
import { color, MIN_TOUCH, radius, space, text } from "../theme/tokens";

export type ButtonVariant = "primary" | "secondary" | "danger" | "quiet";

/**
 * The apps' button: gold primary (text on `bg`), outlined secondary, red danger, and a
 * quiet text button. Busy shows a spinner and blocks presses; at least 44 pt tall.
 */
export function Button({
	label,
	onPress,
	variant = "primary",
	busy = false,
	disabled = false,
	icon,
	accessibilityHint,
	style,
}: {
	label: string;
	onPress: () => void;
	variant?: ButtonVariant;
	busy?: boolean;
	disabled?: boolean;
	icon?: ReactNode;
	accessibilityHint?: string;
	style?: StyleProp<ViewStyle>;
}) {
	const off = disabled || busy;
	return (
		<PressableScale
			onPress={onPress}
			disabled={off}
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityHint={accessibilityHint}
			style={[styles.base, styles[variant], off && styles.off, style]}
		>
			{busy ? (
				<ActivityIndicator
					color={variant === "primary" ? color.bg : color.ink}
					accessibilityLabel={`${label}, in progress`}
				/>
			) : (
				<>
					{icon}
					<Text style={[styles.label, labelStyles[variant]]}>{label}</Text>
				</>
			)}
		</PressableScale>
	);
}

const styles = StyleSheet.create({
	base: {
		minHeight: MIN_TOUCH + 4,
		paddingHorizontal: space[5],
		borderRadius: radius.full,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space[2],
	},
	primary: { backgroundColor: color.accent },
	secondary: {
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	danger: { backgroundColor: color.error },
	quiet: { paddingHorizontal: space[3] },
	off: { opacity: 0.55 },
	label: { ...text.bodyStrong, textAlign: "center" },
});

const labelStyles = StyleSheet.create({
	primary: { color: color.bg },
	secondary: { color: color.ink },
	danger: { color: color.bg },
	quiet: { color: color.ink2 },
});

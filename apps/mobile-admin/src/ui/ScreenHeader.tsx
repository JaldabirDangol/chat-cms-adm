import { color, space, text } from "@lqz/mobile-kit/theme";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** How long the title must be held for `onTitleHold` (the hidden vault). */
export const TITLE_HOLD_MS = 3000;

/**
 * Top bar of a tab: optional leading element, title + subtitle, optional trailing element.
 * `onTitleHold` runs when the title is held for 3 seconds; nothing on screen shows it.
 */
export function ScreenHeader({
	title,
	subtitle,
	leading,
	trailing,
	onTitleHold,
}: {
	title: string;
	subtitle?: string | null;
	leading?: ReactNode;
	trailing?: ReactNode;
	onTitleHold?: () => void;
}) {
	const insets = useSafeAreaInsets();
	return (
		<View style={[styles.bar, { paddingTop: insets.top + space[2] }]}>
			{leading}
			<Pressable
				style={styles.titles}
				disabled={!onTitleHold}
				onLongPress={onTitleHold}
				delayLongPress={TITLE_HOLD_MS}
				accessible={false}
			>
				<Text
					style={[text.title, styles.title]}
					numberOfLines={1}
					accessibilityRole="header"
				>
					{title}
				</Text>
				{subtitle ? (
					<Text style={styles.subtitle} numberOfLines={1}>
						{subtitle}
					</Text>
				) : null}
			</Pressable>
			{trailing}
		</View>
	);
}

const styles = StyleSheet.create({
	bar: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		paddingHorizontal: space[4],
		paddingBottom: space[3],
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
		backgroundColor: color.bg2,
	},
	titles: { flex: 1, minWidth: 0 },
	title: { fontSize: 18, lineHeight: 24 },
	subtitle: { ...text.caption, fontSize: 12, lineHeight: 16 },
});

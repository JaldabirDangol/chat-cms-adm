import { color, space, text } from "@lqz/mobile-kit/theme";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Top bar of a tab: optional leading element, title + subtitle, optional trailing element. */
export function ScreenHeader({
	title,
	subtitle,
	leading,
	trailing,
}: {
	title: string;
	subtitle?: string | null;
	leading?: ReactNode;
	trailing?: ReactNode;
}) {
	const insets = useSafeAreaInsets();
	return (
		<View style={[styles.bar, { paddingTop: insets.top + space[2] }]}>
			{leading}
			<View style={styles.titles}>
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
			</View>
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

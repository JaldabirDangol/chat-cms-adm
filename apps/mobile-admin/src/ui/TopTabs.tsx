import { useHaptics } from "@lqz/mobile-kit";
import { color, MIN_TOUCH, space, text } from "@lqz/mobile-kit/theme";
import { Pressable, StyleSheet, Text, View } from "react-native";

/**
 * Switches between whole views of a screen (Dashboard: Chats | Visitors). Sits flush under
 * the header like page tabs: equal widths, gold text and underline on the open one. Looks
 * nothing like the pill filters (Chips) or the period picker inside a view, so the two
 * levels aren't confused.
 */
export function TopTabs<K extends string>({
	items,
	selected,
	onSelect,
	label,
}: {
	items: readonly { key: K; label: string }[];
	selected: K;
	onSelect: (key: K) => void;
	label: string;
}) {
	const haptics = useHaptics();
	return (
		<View
			style={styles.bar}
			accessibilityRole="tablist"
			accessibilityLabel={label}
		>
			{items.map((t) => {
				const active = t.key === selected;
				return (
					<Pressable
						key={t.key}
						onPress={() => {
							if (active) return;
							haptics.play("select");
							onSelect(t.key);
						}}
						style={styles.tab}
						accessibilityRole="tab"
						accessibilityLabel={t.label}
						accessibilityState={{ selected: active }}
					>
						<Text style={[styles.text, active && styles.activeText]}>
							{t.label}
						</Text>
						<View style={[styles.line, active && styles.activeLine]} />
					</Pressable>
				);
			})}
		</View>
	);
}

const styles = StyleSheet.create({
	bar: {
		flexDirection: "row",
		// Covers the header's bottom line: the tabs read as part of the header.
		marginTop: -StyleSheet.hairlineWidth,
		backgroundColor: color.bg2,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
	},
	tab: { flex: 1, minHeight: MIN_TOUCH, justifyContent: "flex-end" },
	text: {
		...text.body,
		fontSize: 15,
		textAlign: "center",
		color: color.ink2,
		paddingBottom: space[2],
	},
	activeText: { color: color.accent, fontFamily: text.bodyStrong.fontFamily },
	line: {
		height: 3,
		marginHorizontal: space[6],
		borderTopLeftRadius: 3,
		borderTopRightRadius: 3,
	},
	activeLine: { backgroundColor: color.accent },
});

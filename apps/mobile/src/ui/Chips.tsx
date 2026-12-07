import { useHaptics } from "@lqz/mobile-kit";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { ScrollView, StyleSheet, Text } from "react-native";

export type Chip = { key: string; label: string };

/** A horizontal row of choice chips (categories, rules / games); gold when selected. */
export function Chips({
	items,
	selected,
	onSelect,
	label,
}: {
	items: readonly Chip[];
	selected: string;
	onSelect: (key: string) => void;
	label: string;
}) {
	const haptics = useHaptics();
	return (
		<ScrollView
			horizontal
			showsHorizontalScrollIndicator={false}
			contentContainerStyle={styles.row}
			accessibilityLabel={label}
			accessibilityRole="tablist"
			style={styles.scroll}
		>
			{items.map((c) => {
				const active = c.key === selected;
				return (
					<PressableScale
						key={c.key}
						onPress={() => {
							if (active) return;
							haptics.play("select");
							onSelect(c.key);
						}}
						accessibilityRole="tab"
						accessibilityLabel={c.label}
						accessibilityState={{ selected: active }}
						style={[styles.chip, active && styles.active]}
					>
						<Text
							style={[styles.text, active && styles.activeText]}
							numberOfLines={1}
						>
							{c.label}
						</Text>
					</PressableScale>
				);
			})}
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	scroll: { flexGrow: 0, flexShrink: 0 },
	row: {
		gap: space[2],
		paddingHorizontal: space[4],
		paddingVertical: space[3],
	},
	chip: {
		minHeight: MIN_TOUCH - 4,
		paddingHorizontal: space[4],
		borderRadius: radius.full,
		justifyContent: "center",
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	active: { backgroundColor: color.accent, borderColor: color.accent },
	text: { ...text.body, fontSize: 14 },
	activeText: { color: color.bg, fontFamily: text.bodyStrong.fontFamily },
});

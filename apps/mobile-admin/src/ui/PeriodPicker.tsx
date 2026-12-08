import { useHaptics } from "@lqz/mobile-kit";
import { color, radius, space, text } from "@lqz/mobile-kit/theme";
import { Pressable, StyleSheet, Text, View } from "react-native";

/**
 * Picks the time span of the numbers below it ("Last 7 / 30 / 90 days"). A small segmented
 * control with a caption, in quiet colours (no gold): it filters the view, it doesn't
 * change it, unlike TopTabs above it.
 */
export function PeriodPicker<K extends number>({
	periods,
	selected,
	onSelect,
}: {
	periods: readonly K[];
	selected: K;
	onSelect: (days: K) => void;
}) {
	const haptics = useHaptics();
	return (
		<View style={styles.row}>
			<Text style={styles.caption}>Last</Text>
			<View
				style={styles.track}
				accessibilityRole="radiogroup"
				accessibilityLabel="Period"
			>
				{periods.map((d) => {
					const active = d === selected;
					return (
						<Pressable
							key={d}
							onPress={() => {
								if (active) return;
								haptics.play("select");
								onSelect(d);
							}}
							hitSlop={{ top: 6, bottom: 6 }}
							style={[styles.segment, active && styles.active]}
							accessibilityRole="radio"
							accessibilityLabel={`Last ${d} days`}
							accessibilityState={{ checked: active }}
						>
							<Text style={[styles.text, active && styles.activeText]}>
								{d}
							</Text>
						</Pressable>
					);
				})}
			</View>
			<Text style={styles.caption}>days</Text>
		</View>
	);
}

const styles = StyleSheet.create({
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[2],
		paddingHorizontal: space[4],
		paddingTop: space[4],
	},
	caption: { ...text.body, fontSize: 14, color: color.ink2 },
	track: {
		flexDirection: "row",
		padding: 2,
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.bg2,
	},
	segment: {
		minWidth: 48,
		minHeight: 36,
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: space[3],
		borderRadius: radius.md - 2,
	},
	active: { backgroundColor: color.surface2 },
	text: {
		...text.body,
		fontSize: 14,
		color: color.ink2,
		fontVariant: ["tabular-nums"],
	},
	activeText: { color: color.ink, fontFamily: text.bodyStrong.fontFamily },
});

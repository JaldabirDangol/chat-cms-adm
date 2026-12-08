/**
 * Pieces shared by the Dashboard's two views (Chats, Visitors): figures that count up on
 * first open, bar charts that grow from the baseline, and titled sections.
 */
import { color, space, text } from "@lqz/mobile-kit/theme";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withTiming,
} from "react-native-reanimated";

export const num = (n: number) => n.toLocaleString();

/** Figures count up once (first open), never on the 60 s refresh. */
const counted = new Set<string>();
export function CountUp({ id, value }: { id: string; value: number }) {
	const reduced = useReducedMotion();
	const first = useRef(!counted.has(id) && !reduced);
	const [shown, setShown] = useState(first.current ? 0 : value);
	useEffect(() => {
		if (!first.current) {
			setShown(value);
			return;
		}
		first.current = false;
		counted.add(id);
		const start = Date.now();
		let frame = 0;
		const step = () => {
			const t = Math.min(1, (Date.now() - start) / 600);
			const eased = 1 - (1 - t) ** 4;
			setShown(Math.round(value * eased));
			if (t < 1) frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
		return () => cancelAnimationFrame(frame);
	}, [id, value]);
	return <>{num(shown)}</>;
}

const CHART_HEIGHT = 120;

export function Bars({
	values,
	label,
	highlightLast = false,
	highlight = null,
}: {
	values: number[];
	label: string;
	highlightLast?: boolean;
	highlight?: number | null;
}) {
	const max = Math.max(1, ...values);
	return (
		<View
			style={[styles.chart, values.length > 45 && styles.dense]}
			accessible
			accessibilityRole="image"
			accessibilityLabel={label}
		>
			{values.map((v, i) => (
				<Bar
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed-length series
					key={i}
					index={i}
					count={values.length}
					fraction={v / max}
					strong={(highlightLast && i === values.length - 1) || i === highlight}
				/>
			))}
		</View>
	);
}

function Bar({
	index,
	count,
	fraction,
	strong,
}: {
	index: number;
	count: number;
	fraction: number;
	strong: boolean;
}) {
	const reduced = useReducedMotion();
	const grow = useSharedValue(reduced ? 1 : 0);
	useEffect(() => {
		if (reduced) return;
		// The whole series grows within about 600 ms, whatever its length (7 to 90 bars).
		grow.value = withDelay(
			Math.round((index * 600) / Math.max(30, count)),
			withTiming(1, { duration: 240 }),
		);
	}, [grow, index, count, reduced]);
	const style = useAnimatedStyle(() => ({
		transform: [{ scaleY: grow.value }],
	}));
	return (
		<View style={styles.barSlot}>
			<Animated.View
				style={[
					styles.bar,
					{ height: Math.max(2, Math.round(fraction * CHART_HEIGHT)) },
					strong && styles.barStrong,
					style,
				]}
			/>
		</View>
	);
}

export function Section({
	title,
	note,
	children,
}: {
	title: string;
	note?: string;
	children: ReactNode;
}) {
	return (
		<View style={styles.section}>
			<View style={styles.sectionHead}>
				<Text
					style={[text.title, styles.sectionTitle]}
					accessibilityRole="header"
				>
					{title}
				</Text>
				{note ? <Text style={text.caption}>{note}</Text> : null}
			</View>
			{children}
		</View>
	);
}

const styles = StyleSheet.create({
	section: { gap: space[3] },
	sectionHead: { gap: 2 },
	sectionTitle: { fontSize: 18, lineHeight: 24 },
	chart: {
		height: CHART_HEIGHT,
		flexDirection: "row",
		alignItems: "flex-end",
		gap: 2,
		borderBottomWidth: 1,
		borderBottomColor: color.lineStrong,
	},
	dense: { gap: 1 },
	barSlot: { flex: 1, justifyContent: "flex-end" },
	bar: {
		borderTopLeftRadius: 2,
		borderTopRightRadius: 2,
		backgroundColor: color.violet,
		transformOrigin: "bottom",
	},
	barStrong: { backgroundColor: color.accent },
});

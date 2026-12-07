import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, radius, space, text, withAlpha } from "@lqz/mobile-kit/theme";
import { Image } from "expo-image";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { type Upload, uploadStatus } from "../lib/gallery";

/** Photos on their way to the gallery: progress each, Retry and remove on a failure. */
export function UploadStrip({
	uploads,
	onRetry,
	onRemove,
}: {
	uploads: readonly Upload[];
	onRetry: (key: string) => void;
	onRemove: (key: string) => void;
}) {
	const status = uploadStatus(uploads);
	if (!status) return null;
	const problem = uploads.find((u) => u.error)?.error;
	return (
		<View style={styles.wrap}>
			<Text style={styles.status} accessibilityLiveRegion="polite">
				{status}
			</Text>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				contentContainerStyle={styles.row}
			>
				{uploads.map((u) => {
					const failed = u.status === "error";
					const percent = Math.round(u.progress * 100);
					return (
						<View key={u.key} style={[styles.tile, failed && styles.failed]}>
							<Image
								source={{ uri: u.uri }}
								style={[StyleSheet.absoluteFill, styles.dim]}
								contentFit="cover"
								accessible
								accessibilityLabel={`${u.name}, ${
									failed
										? (u.error ?? "not uploaded")
										: u.status === "waiting"
											? "waiting"
											: `${percent}% uploaded`
								}`}
							/>
							{failed ? (
								u.final ? null : (
									<PressableScale
										style={styles.retry}
										onPress={() => onRetry(u.key)}
										accessibilityRole="button"
										accessibilityLabel={`Retry uploading ${u.name}`}
									>
										<Text style={styles.retryText}>Retry</Text>
									</PressableScale>
								)
							) : (
								<View style={styles.track}>
									<View style={[styles.fill, { width: `${percent}%` }]} />
								</View>
							)}
							<PressableScale
								style={styles.remove}
								onPress={() => onRemove(u.key)}
								accessibilityRole="button"
								accessibilityLabel={`${failed ? "Remove" : "Cancel"} ${u.name}`}
								hitSlop={10}
							>
								<Text style={styles.removeText}>×</Text>
							</PressableScale>
						</View>
					);
				})}
			</ScrollView>
			{problem ? <Text style={styles.problem}>{problem}</Text> : null}
		</View>
	);
}

const styles = StyleSheet.create({
	wrap: {
		gap: space[2],
		paddingVertical: space[3],
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
	},
	status: { ...text.caption, fontSize: 12, paddingHorizontal: space[4] },
	row: { gap: space[2], paddingHorizontal: space[4] },
	tile: {
		width: 84,
		height: 84,
		borderRadius: radius.md,
		overflow: "hidden",
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	failed: { borderWidth: 2, borderColor: color.error },
	dim: { opacity: 0.6 },
	track: {
		position: "absolute",
		left: 6,
		right: 6,
		bottom: 6,
		height: 5,
		borderRadius: 3,
		overflow: "hidden",
		backgroundColor: withAlpha(color.bg, 0.75),
	},
	fill: { height: 5, backgroundColor: color.accent },
	retry: {
		position: "absolute",
		left: 0,
		right: 0,
		bottom: 0,
		height: 44,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: withAlpha(color.bg, 0.8),
	},
	retryText: { ...text.bodyStrong, fontSize: 13 },
	remove: {
		position: "absolute",
		top: 3,
		right: 3,
		width: 24,
		height: 24,
		borderRadius: 12,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: withAlpha(color.bg, 0.85),
	},
	removeText: { color: color.ink, fontSize: 18, lineHeight: 20 },
	problem: {
		...text.body,
		fontSize: 13,
		color: color.error,
		paddingHorizontal: space[4],
	},
});

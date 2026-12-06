import { formatBytes } from "@lqz/mobile-kit/chat";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, radius, space, text, withAlpha } from "@lqz/mobile-kit/theme";
import { Image } from "expo-image";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { DraftFile } from "../lib/attachments";

const TILE = 64;

/** The files waiting to be sent, above the composer: progress, retry, remove. */
export function AttachmentTray({
	files,
	notice,
	onRemove,
	onRetry,
}: {
	files: readonly DraftFile[];
	notice: string | null;
	onRemove: (key: string) => void;
	onRetry: (key: string) => void;
}) {
	if (files.length === 0 && !notice) return null;
	return (
		<View style={styles.wrap}>
			{files.length > 0 ? (
				<ScrollView
					horizontal
					showsHorizontalScrollIndicator={false}
					contentContainerStyle={styles.row}
					keyboardShouldPersistTaps="handled"
				>
					{files.map((f) => (
						<Tile key={f.key} file={f} onRemove={onRemove} onRetry={onRetry} />
					))}
				</ScrollView>
			) : null}
			{notice ? (
				<Text style={styles.notice} accessibilityLiveRegion="polite">
					{notice}
				</Text>
			) : null}
		</View>
	);
}

function Tile({
	file: f,
	onRemove,
	onRetry,
}: {
	file: DraftFile;
	onRemove: (key: string) => void;
	onRetry: (key: string) => void;
}) {
	const failed = f.status === "error";
	const busy = f.status === "uploading" || f.status === "preparing";
	const state = failed
		? (f.error ?? "Upload failed")
		: busy
			? f.status === "preparing"
				? "Preparing"
				: `Uploading ${Math.round(f.progress * 100)}%`
			: "Ready";
	return (
		<View
			style={[
				styles.tile,
				!f.isImage && styles.fileTile,
				failed && styles.failed,
			]}
			accessible
			accessibilityLabel={`${f.name}, ${state}`}
		>
			{f.isImage ? (
				<Image
					source={{ uri: f.uri }}
					style={[StyleSheet.absoluteFill, busy && styles.dim]}
					contentFit="cover"
					transition={150}
				/>
			) : (
				<View style={styles.fileText}>
					<Text style={styles.fileName} numberOfLines={2}>
						{f.name}
					</Text>
					<Text style={text.caption} numberOfLines={1}>
						{failed ? "Failed" : f.size != null ? formatBytes(f.size) : ""}
					</Text>
				</View>
			)}
			{busy ? (
				<View style={styles.progressTrack}>
					<View
						style={[
							styles.progressFill,
							{ width: `${Math.max(4, Math.round(f.progress * 100))}%` },
						]}
					/>
				</View>
			) : null}
			{failed ? (
				<PressableScale
					style={styles.retry}
					onPress={() => onRetry(f.key)}
					accessibilityRole="button"
					accessibilityLabel={`Retry uploading ${f.name}`}
					hitSlop={6}
				>
					<Text style={styles.retryText}>↻</Text>
				</PressableScale>
			) : null}
			<PressableScale
				style={styles.remove}
				onPress={() => onRemove(f.key)}
				accessibilityRole="button"
				accessibilityLabel={`Remove ${f.name}`}
				hitSlop={10}
			>
				<Text style={styles.removeText}>×</Text>
			</PressableScale>
		</View>
	);
}

const styles = StyleSheet.create({
	wrap: {
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: color.line,
		backgroundColor: color.bg,
		paddingTop: space[2],
		gap: space[1],
	},
	row: { gap: space[2], paddingHorizontal: space[3] },
	tile: {
		width: TILE,
		height: TILE,
		borderRadius: radius.lg,
		overflow: "hidden",
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	fileTile: { width: 168 },
	failed: { borderColor: withAlpha(color.error, 0.7) },
	dim: { opacity: 0.6 },
	fileText: { flex: 1, padding: space[2], paddingRight: 28, gap: 2 },
	fileName: { ...text.body, fontSize: 13, lineHeight: 17 },
	progressTrack: {
		position: "absolute",
		left: 6,
		right: 6,
		bottom: 6,
		height: 4,
		borderRadius: 2,
		backgroundColor: withAlpha(color.bg, 0.7),
		overflow: "hidden",
	},
	progressFill: { height: 4, backgroundColor: color.accent },
	retry: {
		position: "absolute",
		left: 4,
		bottom: 4,
		width: 26,
		height: 26,
		borderRadius: 13,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: color.bg,
	},
	retryText: { color: color.ink, fontSize: 16, lineHeight: 18 },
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
	notice: {
		...text.caption,
		fontSize: 12,
		color: color.warning,
		paddingHorizontal: space[4],
	},
});

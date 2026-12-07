import type { Attachment } from "@lqz/chat-core/api/schemas";
import { useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { PressableScale } from "../motion/PressableScale";
import { color, space, text } from "../theme/tokens";
import { formatBytes } from "./attachments";
import { type OpenFileResult, openFile } from "./openFile";

const PROBLEM: Record<Exclude<OpenFileResult, "opened">, string> = {
	noApp: "No app on this phone can open this file.",
	failed: "Couldn’t open the file. Tap to try again.",
};

/** A file in a chat: name and size; tap downloads it and opens it in another app. */
export function FileCard({ file: a }: { file: Attachment }) {
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const running = useRef(false);
	const open = async () => {
		if (running.current) return;
		running.current = true;
		setBusy(true);
		setProblem(null);
		const result = await openFile(a);
		running.current = false;
		setBusy(false);
		if (result !== "opened") setProblem(PROBLEM[result]);
	};
	return (
		<PressableScale
			style={styles.file}
			onPress={() => void open()}
			accessibilityRole="button"
			accessibilityLabel={`Open file ${a.name}, ${formatBytes(a.size)}`}
			accessibilityState={{ busy }}
		>
			<View style={styles.icon}>
				{busy ? (
					<ActivityIndicator color={color.accent} />
				) : (
					<View style={styles.glyph} />
				)}
			</View>
			<View style={styles.text}>
				<Text style={[text.body, styles.name]} numberOfLines={1}>
					{a.name}
				</Text>
				{problem ? (
					<Text
						style={[text.caption, styles.problem]}
						accessibilityLiveRegion="polite"
					>
						{problem}
					</Text>
				) : (
					<Text style={text.caption}>
						{formatBytes(a.size)} · {busy ? "Opening…" : "Tap to open"}
					</Text>
				)}
			</View>
		</PressableScale>
	);
}

const styles = StyleSheet.create({
	file: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		maxWidth: 288,
		borderRadius: 14,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.surface,
		paddingVertical: space[2],
		paddingLeft: space[2],
		paddingRight: space[3],
	},
	icon: {
		width: 40,
		height: 40,
		borderRadius: 10,
		backgroundColor: color.bg2,
		alignItems: "center",
		justifyContent: "center",
	},
	glyph: {
		width: 14,
		height: 18,
		borderRadius: 2,
		borderWidth: 1.5,
		borderColor: color.ink2,
	},
	text: { flexShrink: 1, minWidth: 0 },
	name: { fontSize: 14 },
	problem: { color: color.error },
});

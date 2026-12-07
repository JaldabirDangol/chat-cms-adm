import { myNoteQuery } from "@lqz/chat-core/chat/queries";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, radius, space, text, withAlpha } from "@lqz/mobile-kit/theme";
import { useQuery } from "@tanstack/react-query";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { NoteSheet } from "./NoteSheet";

/** The note on the Account page: what is saved now; tap to write or change it. */
export function NoteCard({ userId }: { userId: string }) {
	const note = useQuery(myNoteQuery(userId));
	const [open, setOpen] = useState(false);
	const body = note.data?.note ?? null;
	return (
		<>
			<PressableScale
				style={[styles.card, body ? styles.filled : null]}
				onPress={() => setOpen(true)}
				accessibilityRole="button"
				accessibilityLabel={body ? `Your note: ${body}` : "Keep a note"}
				accessibilityHint="Opens the note to edit it"
			>
				<View style={styles.icon}>
					<SymbolView
						name={{ ios: "note.text", android: "edit_note" }}
						size={24}
						tintColor={color.accent}
					/>
				</View>
				<View style={styles.main}>
					<View style={styles.top}>
						<Text style={[text.bodyStrong, styles.title]}>
							{body ? "Your note" : "Keep a note"}
						</Text>
						{note.data ? (
							<Text style={styles.action}>{body ? "Edit" : "Add"}</Text>
						) : null}
					</View>
					<Text
						style={[styles.body, body ? styles.bodyFilled : null]}
						numberOfLines={5}
					>
						{body ??
							(note.isPending
								? "Loading…"
								: note.isError
									? "Couldn’t load your note. Tap to try again."
									: "Something to remember, like your game ID, server or best time to reach you.")}
					</Text>
				</View>
			</PressableScale>
			<NoteSheet userId={userId} open={open} onClose={() => setOpen(false)} />
		</>
	);
}

const styles = StyleSheet.create({
	card: {
		flexDirection: "row",
		gap: space[3],
		padding: space[4],
		borderRadius: radius.xl,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.bg2,
	},
	filled: { borderColor: withAlpha(color.accent, 0.45) },
	icon: {
		width: 40,
		height: 40,
		borderRadius: radius.full,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: withAlpha(color.accent, 0.12),
	},
	main: { flex: 1, minWidth: 0, gap: space[1] },
	top: { flexDirection: "row", alignItems: "center", gap: space[2] },
	title: { flex: 1 },
	action: { ...text.bodyStrong, fontSize: 14, color: color.accent },
	body: { ...text.body, fontSize: 14, lineHeight: 20, color: color.ink2 },
	bodyFilled: { fontSize: 15, lineHeight: 22, color: color.ink },
});

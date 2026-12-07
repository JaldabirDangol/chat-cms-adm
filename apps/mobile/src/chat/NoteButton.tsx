import { myNoteQuery } from "@lqz/chat-core/chat/queries";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { useQuery } from "@tanstack/react-query";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { NoteSheet } from "../account/NoteSheet";

/** "Note" in the chat header, as on the website; gold once there is a note. */
export function NoteButton({ userId }: { userId: string }) {
	const [open, setOpen] = useState(false);
	const has = Boolean(useQuery(myNoteQuery(userId)).data?.note);
	const tint = has ? color.accent : color.ink;
	return (
		<View>
			<PressableScale
				style={[styles.button, has && styles.has]}
				onPress={() => setOpen(true)}
				accessibilityRole="button"
				accessibilityLabel={has ? "Your note" : "Keep a note"}
			>
				<SymbolView
					name={{ ios: "note.text", android: "edit_note" }}
					size={20}
					tintColor={tint}
				/>
				<Text style={[styles.label, { color: tint }]}>Note</Text>
			</PressableScale>
			<NoteSheet userId={userId} open={open} onClose={() => setOpen(false)} />
		</View>
	);
}

const styles = StyleSheet.create({
	button: {
		minHeight: MIN_TOUCH,
		flexDirection: "row",
		alignItems: "center",
		gap: space[1],
		paddingHorizontal: space[3],
		borderRadius: radius.full,
		borderWidth: 1,
		borderColor: color.lineStrong,
	},
	has: { borderColor: color.accent },
	label: { ...text.bodyStrong, fontSize: 14 },
});

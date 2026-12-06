import { isApiError } from "@lqz/chat-core/api/client";
import { setMyNote } from "@lqz/chat-core/api/endpoints";
import { type CustomerNote, MAX_NOTE_LENGTH } from "@lqz/chat-core/api/schemas";
import { chatKeys, myNoteQuery } from "@lqz/chat-core/chat/queries";
import { color, radius, space, text } from "@lqz/mobile-kit/theme";
import { Button } from "@lqz/mobile-kit/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
	ActivityIndicator,
	StyleSheet,
	Text,
	TextInput,
	View,
} from "react-native";

/**
 * The customer's note for the team (docs/api/notes-v1.md; same wording as the website's
 * YourNote). The team sees it next to the conversation.
 */
export function YourNote({ userId }: { userId: string }) {
	const qc = useQueryClient();
	const note = useQuery(myNoteQuery(userId));
	const saved = note.data?.note ?? "";
	const [draft, setDraft] = useState(saved);
	const [savedFlash, setSavedFlash] = useState(false);
	useEffect(() => setDraft(saved), [saved]);

	const save = useMutation({
		mutationFn: (value: string | null) => setMyNote(value),
		onSuccess: (next) => {
			qc.setQueryData<CustomerNote>(chatKeys.note(userId), next);
			setSavedFlash(true);
			setTimeout(() => setSavedFlash(false), 2000);
		},
	});

	if (note.isPending) {
		return <ActivityIndicator color={color.ink2} style={styles.loading} />;
	}
	if (note.isError) {
		return (
			<View style={styles.wrap}>
				<Text style={styles.hint}>Couldn’t load your note.</Text>
				<Button
					label="Retry"
					variant="secondary"
					onPress={() => void note.refetch()}
				/>
			</View>
		);
	}

	const dirty = draft.trim() !== saved;
	const error = save.error
		? isApiError(save.error) && !save.error.isUnavailable
			? save.error.message
			: "Couldn’t save. Try again."
		: null;

	return (
		<View style={styles.wrap}>
			<Text style={styles.hint}>
				Anything the team should keep in mind — e.g. your game ID, server or
				best time to reach you. The team can read this.
			</Text>
			<TextInput
				value={draft}
				onChangeText={setDraft}
				multiline
				maxLength={MAX_NOTE_LENGTH}
				placeholder="Write a note for the team"
				placeholderTextColor={color.ink3}
				accessibilityLabel="Your note for the team"
				style={styles.input}
				textAlignVertical="top"
				keyboardAppearance="dark"
			/>
			<View style={styles.row}>
				<Text
					style={[text.caption, error ? styles.error : null]}
					accessibilityLiveRegion="polite"
				>
					{error ??
						(savedFlash ? "Saved" : `${draft.length} / ${MAX_NOTE_LENGTH}`)}
				</Text>
				<Button
					label="Save note"
					variant="secondary"
					busy={save.isPending}
					disabled={!dirty}
					onPress={() => save.mutate(draft.trim() || null)}
				/>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	wrap: { gap: space[2] },
	loading: { padding: space[4] },
	hint: { ...text.body, fontSize: 13, lineHeight: 19, color: color.ink2 },
	input: {
		...text.body,
		minHeight: 96,
		padding: space[3],
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space[3],
	},
	error: { color: color.error },
});

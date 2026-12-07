/**
 * The customer's note (docs/api/notes-v1.md), edited in a bottom sheet. The team sees it next
 * to the conversation, so no text here may call it private. Wording: owner, 2026-12-07.
 * Opened from the chat header and from Account. Text that isn't saved yet is still there when
 * the sheet is opened again.
 */
import { isApiError } from "@lqz/chat-core/api/client";
import { setMyNote } from "@lqz/chat-core/api/endpoints";
import { type CustomerNote, MAX_NOTE_LENGTH } from "@lqz/chat-core/api/schemas";
import { chatKeys, myNoteQuery } from "@lqz/chat-core/chat/queries";
import { useHaptics } from "@lqz/mobile-kit";
import { color, radius, space, text } from "@lqz/mobile-kit/theme";
import { Button, StateView, useKeyboardHeight } from "@lqz/mobile-kit/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
	Modal,
	Pressable,
	StyleSheet,
	Text,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function NoteSheet({
	userId,
	open,
	onClose,
}: {
	userId: string;
	open: boolean;
	onClose: () => void;
}) {
	const qc = useQueryClient();
	const haptics = useHaptics();
	const insets = useSafeAreaInsets();
	const keyboard = useKeyboardHeight();
	const note = useQuery(myNoteQuery(userId));
	const saved = note.data?.note ?? "";
	const [draft, setDraft] = useState(saved);
	useEffect(() => setDraft(saved), [saved]);

	const save = useMutation({
		mutationFn: (value: string | null) => setMyNote(value),
		onSuccess: (next) => {
			qc.setQueryData<CustomerNote>(chatKeys.note(userId), next);
			haptics.play("success");
			onClose();
		},
		onError: () => haptics.play("error"),
	});
	const error = save.error
		? isApiError(save.error) && !save.error.isUnavailable
			? save.error.message
			: "Couldn’t save. Try again."
		: null;
	const close = () => {
		if (save.isPending) return;
		save.reset();
		onClose();
	};

	return (
		<Modal
			visible={open}
			transparent
			animationType="slide"
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={close}
		>
			<View style={[styles.backdrop, { paddingBottom: keyboard }]}>
				<Pressable
					style={StyleSheet.absoluteFill}
					onPress={close}
					accessibilityRole="button"
					accessibilityLabel="Close"
				/>
				<View
					style={[
						styles.sheet,
						{ paddingBottom: (keyboard ? 0 : insets.bottom) + space[4] },
					]}
					accessibilityViewIsModal
				>
					<View style={styles.handle} />
					<Text style={text.title} accessibilityRole="header">
						Your note
					</Text>
					<Text style={styles.hint}>
						Something to remember, like your game ID, server or best time to
						reach you.
					</Text>
					{note.data ? (
						<>
							<TextInput
								value={draft}
								onChangeText={setDraft}
								multiline
								maxLength={MAX_NOTE_LENGTH}
								placeholder="Write something to remember"
								placeholderTextColor={color.ink3}
								accessibilityLabel="Your note"
								style={styles.input}
								textAlignVertical="top"
								keyboardAppearance="dark"
							/>
							<Text
								style={[text.caption, error ? styles.error : styles.count]}
								accessibilityLiveRegion={error ? "polite" : "none"}
							>
								{error ?? `${draft.length} / ${MAX_NOTE_LENGTH}`}
							</Text>
							<Button
								label="Save note"
								busy={save.isPending}
								disabled={draft.trim() === saved}
								onPress={() => save.mutate(draft.trim() || null)}
							/>
						</>
					) : (
						<View style={styles.state}>
							{note.isError ? (
								<StateView
									kind="error"
									message="Couldn’t load your note."
									onRetry={() => void note.refetch()}
								/>
							) : (
								<StateView kind="loading" title="Loading your note" />
							)}
						</View>
					)}
				</View>
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	backdrop: {
		flex: 1,
		justifyContent: "flex-end",
		backgroundColor: "rgba(8, 5, 12, 0.6)",
	},
	sheet: {
		gap: space[3],
		borderTopLeftRadius: radius["2xl"],
		borderTopRightRadius: radius["2xl"],
		backgroundColor: color.bg2,
		borderWidth: 1,
		borderColor: color.lineStrong,
		paddingHorizontal: space[4],
		paddingTop: space[2],
	},
	handle: {
		alignSelf: "center",
		width: 36,
		height: 4,
		borderRadius: 2,
		backgroundColor: color.lineStrong,
	},
	hint: { ...text.body, fontSize: 14, lineHeight: 20, color: color.ink2 },
	input: {
		...text.body,
		minHeight: 120,
		maxHeight: 200,
		padding: space[3],
		borderRadius: radius.lg,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	count: { textAlign: "right" },
	error: { color: color.error },
	state: { height: 200 },
});

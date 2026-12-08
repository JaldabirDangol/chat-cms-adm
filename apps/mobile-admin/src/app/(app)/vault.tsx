/**
 * The team's hidden notes (docs/api/vault-v1.md). Opened only from the PIN dialog that
 * appears when the Inbox title is held for 3 seconds. The notes are never cached past this
 * screen; leaving it, or the app going to the background, locks the vault again.
 */
import {
	createVaultNote,
	deleteVaultNote,
	isVaultLocked,
	listVaultNotes,
	lockVault,
	updateVaultNote,
	VAULT_LIMITS,
	type VaultNote,
	type VaultNoteInput,
} from "@lqz/chat-core/api/vault";
import { useHaptics } from "@lqz/mobile-kit";
import { color, MIN_TOUCH, space, text } from "@lqz/mobile-kit/theme";
import { Button, ConfirmDialog, StateView } from "@lqz/mobile-kit/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAppActive } from "../../chat/useAppActive";
import { errorText } from "../../lib/errors";
import { BackButton } from "../../ui/BackButton";
import { Field } from "../../ui/Field";
import { FullModal } from "../../ui/FullModal";
import { ScreenHeader } from "../../ui/ScreenHeader";
import { VaultPinDialog } from "../../vault/VaultPinDialog";
import { clearVaultToken, getVaultToken } from "../../vault/vaultToken";

const NOTES_KEY = ["vault-notes"] as const;
const when = (iso: string) =>
	new Date(iso).toLocaleString(undefined, {
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	});

export default function VaultScreen() {
	const router = useRouter();
	const qc = useQueryClient();
	const haptics = useHaptics();
	const active = useAppActive();
	const [token, setToken] = useState(getVaultToken);
	const tokenRef = useRef(token);
	tokenRef.current = token;
	const [editing, setEditing] = useState<VaultNote | "new" | null>(null);
	const [changePin, setChangePin] = useState(false);

	const leave = () => {
		if (router.canGoBack()) router.back();
		else router.replace("/");
	};

	// Lock on the way out: end the token, forget the notes.
	useEffect(
		() => () => {
			const t = tokenRef.current;
			clearVaultToken();
			qc.removeQueries({ queryKey: NOTES_KEY });
			if (t) void lockVault(t);
		},
		[qc],
	);

	// No token (expired, or opened some other way) or the app left the foreground: close.
	// biome-ignore lint/correctness/useExhaustiveDependencies: leave is stable enough here
	useEffect(() => {
		if (!token || !active) leave();
	}, [token, active]);

	const notes = useQuery({
		queryKey: NOTES_KEY,
		queryFn: ({ signal }) => listVaultNotes(token ?? "", signal),
		enabled: token !== null,
		gcTime: 0,
		staleTime: Number.POSITIVE_INFINITY,
	});

	// The server ended the token (15 minutes, PIN changed elsewhere, API restarted).
	useEffect(() => {
		if (notes.error && isVaultLocked(notes.error)) setToken(null);
	}, [notes.error]);

	if (!token) return <View style={styles.screen} />;

	return (
		<View style={styles.screen}>
			<ScreenHeader
				title="Vault"
				subtitle="Team notes · locks when you leave"
				leading={<BackButton label="Lock and leave" />}
				trailing={
					<Button
						label="PIN"
						variant="quiet"
						accessibilityHint="Change the vault PIN"
						onPress={() => setChangePin(true)}
					/>
				}
			/>
			{notes.data ? (
				<ScrollView contentContainerStyle={styles.content}>
					<Button
						label="New note"
						disabled={notes.data.length >= VAULT_LIMITS.notes}
						onPress={() => {
							haptics.play("select");
							setEditing("new");
						}}
					/>
					{notes.data.length === 0 ? (
						<Text style={styles.muted}>
							No notes yet. Everyone on the team who knows the PIN sees the same
							notes.
						</Text>
					) : (
						<View>
							{notes.data.map((n) => (
								<Pressable
									key={n.id}
									onPress={() => setEditing(n)}
									style={({ pressed }) => [
										styles.row,
										pressed && styles.pressed,
									]}
									accessibilityRole="button"
									accessibilityLabel={n.title}
									accessibilityHint="Opens the note"
								>
									<Text style={text.bodyStrong} numberOfLines={1}>
										{n.title}
									</Text>
									{n.body ? (
										<Text style={styles.preview} numberOfLines={2}>
											{n.body}
										</Text>
									) : null}
									<Text style={text.caption}>
										{when(n.updatedAt)}
										{n.updatedBy ? ` · ${n.updatedBy.name}` : ""}
									</Text>
								</Pressable>
							))}
						</View>
					)}
				</ScrollView>
			) : notes.isError && !isVaultLocked(notes.error) ? (
				<StateView
					kind="error"
					title="Couldn’t open the vault"
					message={errorText(notes.error)}
					onRetry={() => void notes.refetch()}
				/>
			) : (
				<StateView kind="loading" title="Opening the vault" />
			)}
			<NoteEditor
				token={token}
				note={editing}
				onClose={() => setEditing(null)}
				onLocked={() => setToken(null)}
			/>
			<VaultPinDialog
				open={changePin}
				mode="change"
				onUnlocked={() => {
					// Changing the PIN gives this phone a new token; the others are locked.
					setToken(getVaultToken());
					setChangePin(false);
				}}
				onClose={() => setChangePin(false)}
			/>
		</View>
	);
}

function NoteEditor({
	token,
	note,
	onClose,
	onLocked,
}: {
	token: string;
	note: VaultNote | "new" | null;
	onClose: () => void;
	onLocked: () => void;
}) {
	const qc = useQueryClient();
	const haptics = useHaptics();
	const existing = note && note !== "new" ? note : null;
	const [form, setForm] = useState<VaultNoteInput>({ title: "", body: "" });
	const [confirmDelete, setConfirmDelete] = useState(false);

	useEffect(() => {
		if (note === null) return;
		setForm(
			note === "new"
				? { title: "", body: "" }
				: { title: note.title, body: note.body },
		);
	}, [note]);

	const onError = (e: unknown) => {
		haptics.play("error");
		if (isVaultLocked(e)) onLocked();
	};
	const save = useMutation({
		mutationFn: (input: VaultNoteInput) =>
			existing
				? updateVaultNote(token, existing.id, input)
				: createVaultNote(token, input),
		onSuccess: (saved) => {
			haptics.play("success");
			qc.setQueryData<VaultNote[]>(NOTES_KEY, (old) => [
				saved,
				...(old ?? []).filter((n) => n.id !== saved.id),
			]);
			onClose();
		},
		onError,
	});
	const remove = useMutation({
		mutationFn: (id: string) => deleteVaultNote(token, id),
		onSuccess: (_, id) => {
			haptics.play("commit");
			qc.setQueryData<VaultNote[]>(NOTES_KEY, (old) =>
				old?.filter((n) => n.id !== id),
			);
			setConfirmDelete(false);
			onClose();
		},
		onError,
	});
	useEffect(() => {
		if (note === null) {
			save.reset();
			remove.reset();
		}
	}, [note, save.reset, remove.reset]);

	const ready = form.title.trim() !== "" && !save.isPending;
	return (
		<FullModal
			open={note !== null}
			title={existing ? "Edit note" : "New note"}
			onClose={onClose}
		>
			<Field
				label="Title"
				value={form.title}
				onChangeText={(title) => setForm((f) => ({ ...f, title }))}
				maxLength={VAULT_LIMITS.title}
				autoFocus={!existing}
			/>
			<Field
				label="Note"
				value={form.body}
				onChangeText={(body) => setForm((f) => ({ ...f, body }))}
				maxLength={VAULT_LIMITS.body}
				multiline
				style={styles.body}
			/>
			{save.isError ? (
				<Text style={styles.error} accessibilityLiveRegion="polite">
					{errorText(save.error)}
				</Text>
			) : null}
			<Button
				label="Save"
				busy={save.isPending}
				disabled={!ready}
				onPress={() => save.mutate(form)}
			/>
			{existing ? (
				<>
					<Text style={text.caption}>
						Created {when(existing.createdAt)} · changed{" "}
						{when(existing.updatedAt)}
						{existing.updatedBy ? ` by ${existing.updatedBy.name}` : ""}
					</Text>
					<Button
						label="Delete note"
						variant="quiet"
						onPress={() => {
							remove.reset();
							setConfirmDelete(true);
						}}
					/>
				</>
			) : null}
			<ConfirmDialog
				open={confirmDelete}
				title="Delete this note?"
				confirmLabel="Delete"
				busy={remove.isPending}
				error={remove.isError ? errorText(remove.error) : null}
				onConfirm={() => existing && remove.mutate(existing.id)}
				onCancel={() => setConfirmDelete(false)}
			>
				{existing
					? `“${existing.title}” is deleted for the whole team. This can’t be undone.`
					: ""}
			</ConfirmDialog>
		</FullModal>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	content: { padding: space[4], gap: space[4], paddingBottom: space[10] },
	muted: { ...text.body, fontSize: 14, color: color.ink2 },
	error: { ...text.body, color: color.error },
	row: {
		minHeight: MIN_TOUCH + 20,
		gap: 2,
		paddingVertical: space[3],
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: color.line,
	},
	pressed: { backgroundColor: color.bg2 },
	preview: { ...text.body, fontSize: 14, lineHeight: 20, color: color.ink2 },
	body: { minHeight: 220 },
});

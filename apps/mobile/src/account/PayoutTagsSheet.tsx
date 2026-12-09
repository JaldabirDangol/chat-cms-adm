/**
 * The player's payout tags (docs/api/cashout-v1.md): up to 5, each a tag name and an optional
 * image (QR code or screenshot). Only the support team sees them. Opened from the chat header
 * and from Account. The image is shrunk on the phone (long side 1280) before upload.
 */
import { isApiError } from "@lqz/chat-core/api/client";
import {
	addPayoutTag,
	deletePayoutTag,
	updatePayoutTag,
} from "@lqz/chat-core/api/endpoints";
import { MAX_PAYOUT_TAGS, type PayoutTag } from "@lqz/chat-core/api/schemas";
import { chatKeys, payoutTagsQuery } from "@lqz/chat-core/chat/queries";
import { useHaptics } from "@lqz/mobile-kit";
import { avatarSource } from "@lqz/mobile-kit/chat";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text, withAlpha } from "@lqz/mobile-kit/theme";
import { Button, ConfirmDialog, StateView, useKeyboardHeight } from "@lqz/mobile-kit/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import {
	Image,
	Modal,
	Pressable,
	ScrollView,
	StyleSheet,
	Text,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const MAX_PX = 1280;
const errorText = (e: unknown) =>
	isApiError(e) && !e.isUnavailable ? e.message : "Couldn’t save. Try again.";

export function PayoutTagsSheet({
	userId,
	open,
	onClose,
}: {
	userId: string;
	open: boolean;
	onClose: () => void;
}) {
	const insets = useSafeAreaInsets();
	const keyboard = useKeyboardHeight();
	const tags = useQuery(payoutTagsQuery(userId));
	// "new" = add form; a tag id = that tag's edit form.
	const [editing, setEditing] = useState<string | "new" | null>(null);
	const [removing, setRemoving] = useState<PayoutTag | null>(null);
	const qc = useQueryClient();
	const haptics = useHaptics();
	const remove = useMutation({
		mutationFn: (t: PayoutTag) => deletePayoutTag(t.id),
		onSuccess: (_, t) => {
			qc.setQueryData<PayoutTag[]>(chatKeys.payoutTags(userId), (old) =>
				old?.filter((x) => x.id !== t.id),
			);
			haptics.play("success");
			setRemoving(null);
		},
		onError: () => haptics.play("error"),
	});
	const close = () => {
		setEditing(null);
		onClose();
	};
	const list = tags.data ?? [];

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
						Payout tags
					</Text>
					<Text style={styles.hint}>
						Add the tag the team should pay. You can keep up to{" "}
						{MAX_PAYOUT_TAGS}. Only the support team can see them.
					</Text>
					{tags.data ? (
						<ScrollView
							style={styles.scroll}
							contentContainerStyle={styles.scrollContent}
							keyboardShouldPersistTaps="handled"
						>
							{list.length === 0 && editing !== "new" ? (
								<Text style={styles.empty}>No tags yet.</Text>
							) : null}
							{list.map((t) =>
								editing === t.id ? (
									<TagEditor
										key={t.id}
										userId={userId}
										tag={t}
										onDone={() => setEditing(null)}
									/>
								) : (
									<View key={t.id} style={styles.card}>
										<TagThumb uri={t.imageUrl} size={56} />
										<View style={styles.cardMain}>
											<Text style={text.bodyStrong} numberOfLines={2}>
												{t.name}
											</Text>
											<View style={styles.row}>
												<Pressable
													onPress={() => setEditing(t.id)}
													style={styles.link}
													accessibilityRole="button"
													accessibilityLabel={`Edit ${t.name}`}
												>
													<Text style={styles.linkText}>Edit</Text>
												</Pressable>
												<Pressable
													onPress={() => {
														remove.reset();
														setRemoving(t);
													}}
													style={styles.link}
													accessibilityRole="button"
													accessibilityLabel={`Remove ${t.name}`}
												>
													<Text style={[styles.linkText, styles.danger]}>
														Remove
													</Text>
												</Pressable>
											</View>
										</View>
									</View>
								),
							)}
							{editing === "new" ? (
								<TagEditor userId={userId} onDone={() => setEditing(null)} />
							) : (
								<Button
									label={
										list.length >= MAX_PAYOUT_TAGS
											? `Up to ${MAX_PAYOUT_TAGS} tags`
											: "Add a tag"
									}
									variant="secondary"
									disabled={list.length >= MAX_PAYOUT_TAGS}
									onPress={() => setEditing("new")}
								/>
							)}
						</ScrollView>
					) : (
						<View style={styles.state}>
							{tags.isError ? (
								<StateView
									kind="error"
									message="Couldn’t load your tags."
									onRetry={() => void tags.refetch()}
								/>
							) : (
								<StateView kind="loading" title="Loading your tags" />
							)}
						</View>
					)}
				</View>
			</View>
			<ConfirmDialog
				open={removing !== null}
				title="Remove this tag?"
				confirmLabel="Remove"
				busy={remove.isPending}
				error={remove.isError ? errorText(remove.error) : null}
				onConfirm={() => removing && remove.mutate(removing)}
				onCancel={() => setRemoving(null)}
			>
				{removing ? `${removing.name} and its image will be deleted.` : ""}
			</ConfirmDialog>
		</Modal>
	);
}

function TagThumb({ uri, size }: { uri: string | null; size: number }) {
	const box = { width: size, height: size };
	return uri ? (
		<Image
			source={avatarSource(uri)}
			style={[styles.thumb, box]}
			accessibilityIgnoresInvertColors
			accessible={false}
		/>
	) : (
		<View style={[styles.thumb, styles.thumbEmpty, box]}>
			<SymbolView
				name={{ ios: "creditcard", android: "wallet" }}
				size={size * 0.42}
				tintColor={color.ink2}
			/>
		</View>
	);
}

/** Add a tag (no `tag`) or change one. */
function TagEditor({
	userId,
	tag,
	onDone,
}: {
	userId: string;
	tag?: PayoutTag;
	onDone: () => void;
}) {
	const qc = useQueryClient();
	const haptics = useHaptics();
	const [name, setName] = useState(tag?.name ?? "");
	const [picked, setPicked] = useState<string | null>(null); // local file uri
	const [removeImage, setRemoveImage] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);

	const shown = picked ?? (removeImage ? null : (tag?.imageUrl ?? null));
	const trimmed = name.trim();
	const dirty = !tag || trimmed !== tag.name || picked !== null || removeImage;

	const choose = async () => {
		setProblem(null);
		try {
			const res = await ImagePicker.launchImageLibraryAsync({
				mediaTypes: ["images"],
				quality: 1,
				exif: false,
			});
			const a = res.canceled ? null : res.assets[0];
			if (!a) return;
			const ctx = ImageManipulator.manipulate(a.uri);
			if (Math.max(a.width, a.height) > MAX_PX) {
				ctx.resize(a.width >= a.height ? { width: MAX_PX } : { height: MAX_PX });
			}
			const out = await (await ctx.renderAsync()).saveAsync({
				format: SaveFormat.JPEG,
				compress: 0.9,
			});
			setPicked(out.uri);
			setRemoveImage(false);
		} catch {
			setProblem("Couldn’t open your photos. Please try again.");
		}
	};

	const save = useMutation({
		mutationFn: () => {
			const input = {
				name: trimmed,
				image: picked
					? { uri: picked, name: "tag.jpg", type: "image/jpeg" }
					: undefined,
				imageName: "tag.jpg",
				removeImage: removeImage && !picked,
			};
			return tag ? updatePayoutTag(tag.id, input) : addPayoutTag(input);
		},
		onSuccess: (saved) => {
			qc.setQueryData<PayoutTag[]>(chatKeys.payoutTags(userId), (old = []) =>
				tag
					? old.map((t) => (t.id === saved.id ? saved : t))
					: [...old, saved],
			);
			haptics.play("success");
			onDone();
		},
		onError: () => haptics.play("error"),
	});
	const error = problem ?? (save.error ? errorText(save.error) : null);

	return (
		<View style={styles.editor}>
			<Text style={styles.label}>Tag name</Text>
			<TextInput
				value={name}
				onChangeText={setName}
				maxLength={60}
				placeholder="e.g. $yourtag"
				placeholderTextColor={color.ink3}
				autoCapitalize="none"
				autoCorrect={false}
				accessibilityLabel="Tag name"
				style={styles.input}
				keyboardAppearance="dark"
			/>
			<Text style={styles.label}>Image (QR code or screenshot, optional)</Text>
			{shown ? (
				<View style={styles.preview}>
					<Image
						source={picked ? { uri: picked } : avatarSource(shown)}
						style={styles.previewImage}
						resizeMode="contain"
						accessibilityIgnoresInvertColors
						accessible={false}
					/>
					<View style={styles.previewActions}>
						<PressableScale
							onPress={() => void choose()}
							style={styles.pill}
							accessibilityRole="button"
							accessibilityLabel="Replace image"
						>
							<Text style={styles.pillText}>Replace</Text>
						</PressableScale>
						<PressableScale
							onPress={() => {
								setPicked(null);
								setRemoveImage(true);
							}}
							style={styles.pill}
							accessibilityRole="button"
							accessibilityLabel="Remove image"
						>
							<Text style={[styles.pillText, styles.danger]}>Remove</Text>
						</PressableScale>
					</View>
				</View>
			) : (
				<PressableScale
					onPress={() => void choose()}
					style={styles.drop}
					accessibilityRole="button"
					accessibilityLabel="Add an image"
				>
					<View style={styles.dropIcon}>
						<SymbolView
							name={{ ios: "photo.badge.plus", android: "add_photo_alternate" }}
							size={22}
							tintColor={color.accent}
						/>
					</View>
					<Text style={text.bodyStrong}>Add an image</Text>
					<Text style={styles.dropHint}>Tap to choose from your photos</Text>
				</PressableScale>
			)}
			{error ? (
				<Text style={styles.error} accessibilityLiveRegion="polite">
					{error}
				</Text>
			) : null}
			<Button
				label={tag ? "Save changes" : "Save tag"}
				busy={save.isPending}
				disabled={!trimmed || !dirty}
				onPress={() => save.mutate()}
			/>
			<Button
				label="Cancel"
				variant="quiet"
				disabled={save.isPending}
				onPress={onDone}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	backdrop: {
		flex: 1,
		justifyContent: "flex-end",
		backgroundColor: "rgba(8, 5, 12, 0.6)",
	},
	sheet: {
		maxHeight: "92%",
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
	scroll: { flexGrow: 0 },
	scrollContent: { gap: space[3] },
	empty: { ...text.body, fontSize: 14, color: color.ink2, textAlign: "center", paddingVertical: space[3] },
	state: { height: 200 },
	card: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		padding: space[2],
		borderRadius: radius.lg,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.surface,
	},
	cardMain: { flex: 1, minWidth: 0, gap: 2 },
	row: { flexDirection: "row", gap: space[2] },
	link: { minHeight: MIN_TOUCH - 8, justifyContent: "center", paddingRight: space[2] },
	linkText: { ...text.bodyStrong, fontSize: 14, color: color.accent },
	danger: { color: color.error },
	thumb: { borderRadius: radius.md, backgroundColor: color.surface2, overflow: "hidden" },
	thumbEmpty: { alignItems: "center", justifyContent: "center" },
	editor: {
		gap: space[2],
		padding: space[3],
		borderRadius: radius.lg,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	label: { ...text.caption, color: color.ink2 },
	input: {
		...text.body,
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[3],
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.bg,
	},
	drop: {
		minHeight: 120,
		alignItems: "center",
		justifyContent: "center",
		gap: 4,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "dashed",
		borderColor: color.lineStrong,
	},
	dropIcon: {
		width: 44,
		height: 44,
		borderRadius: radius.full,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: withAlpha(color.accent, 0.12),
	},
	dropHint: { ...text.caption, color: color.ink2 },
	preview: {
		borderRadius: radius.lg,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: "rgba(0,0,0,0.3)",
		overflow: "hidden",
	},
	previewImage: { width: "100%", height: 180 },
	previewActions: {
		position: "absolute",
		right: space[2],
		bottom: space[2],
		flexDirection: "row",
		gap: space[2],
	},
	pill: {
		minHeight: 36,
		justifyContent: "center",
		paddingHorizontal: space[3],
		borderRadius: radius.full,
		backgroundColor: withAlpha(color.bg2, 0.92),
	},
	pillText: { ...text.bodyStrong, fontSize: 13 },
	error: { ...text.caption, color: color.error },
});

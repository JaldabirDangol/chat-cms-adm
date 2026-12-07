/**
 * Gallery categories: create, rename, reorder (one place at a time) and delete.
 * Deleting one deletes its photos, so it asks first with the count (gallery-v1.md).
 */
import {
	createGalleryCategory,
	deleteGalleryCategory,
	renameGalleryCategory,
	reorderGalleryCategories,
} from "@lqz/chat-core/api/endpoints";
import {
	GALLERY_CATEGORY_MAX,
	type GalleryCategory,
} from "@lqz/chat-core/api/schemas";
import { useHaptics } from "@lqz/mobile-kit";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { Button, ConfirmDialog } from "@lqz/mobile-kit/ui";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { errorText } from "../lib/errors";
import { moveId } from "../lib/gallery";
import { Field } from "../ui/Field";
import { FullModal } from "../ui/FullModal";

const photos = (n: number) => `${n} ${n === 1 ? "photo" : "photos"}`;

export function Categories({
	open,
	categories,
	onClose,
	onChanged,
}: {
	open: boolean;
	categories: readonly GalleryCategory[];
	onClose: () => void;
	onChanged: () => Promise<unknown>;
}) {
	const haptics = useHaptics();
	const [name, setName] = useState("");
	const [editing, setEditing] = useState<{ id: string; name: string } | null>(
		null,
	);
	const [target, setTarget] = useState<GalleryCategory | null>(null);
	const done = async () => {
		haptics.play("commit");
		await onChanged();
	};
	const onError = () => haptics.play("error");
	const create = useMutation({
		mutationFn: () => createGalleryCategory(name.trim()),
		onSuccess: () => {
			setName("");
			return done();
		},
		onError,
	});
	const rename = useMutation({
		mutationFn: (v: { id: string; name: string }) =>
			renameGalleryCategory(v.id, v.name.trim()),
		onSuccess: () => {
			setEditing(null);
			return done();
		},
		onError,
	});
	const reorder = useMutation({
		mutationFn: (ids: readonly string[]) => reorderGalleryCategories([...ids]),
		onSuccess: done,
		onError,
	});
	const remove = useMutation({
		mutationFn: (id: string) => deleteGalleryCategory(id),
		onSuccess: () => {
			setTarget(null);
			return done();
		},
		onError,
	});
	const ids = categories.map((c) => c.id);
	const listError = rename.error ?? reorder.error;

	return (
		<FullModal open={open} title="Categories" onClose={onClose}>
			<View style={styles.add}>
				<Field
					label="New category"
					value={name}
					onChangeText={setName}
					maxLength={GALLERY_CATEGORY_MAX}
					placeholder="Name"
				/>
				{create.isError ? (
					<Text style={styles.error} accessibilityLiveRegion="polite">
						{errorText(create.error)}
					</Text>
				) : null}
				<Button
					label="Add category"
					busy={create.isPending}
					disabled={!name.trim()}
					onPress={() => create.mutate()}
				/>
			</View>
			{listError ? (
				<Text style={styles.error} accessibilityLiveRegion="polite">
					{errorText(listError)}
				</Text>
			) : null}
			<View>
				{categories.map((c, i) => (
					<View key={c.id} style={styles.item}>
						{editing?.id === c.id ? (
							<View style={styles.edit}>
								<Field
									label={`Rename ${c.name}`}
									value={editing.name}
									onChangeText={(v) => setEditing({ id: c.id, name: v })}
									maxLength={GALLERY_CATEGORY_MAX}
									autoFocus
								/>
								<View style={styles.actions}>
									<Button
										label="Save"
										busy={rename.isPending}
										disabled={!editing.name.trim()}
										onPress={() => rename.mutate(editing)}
										style={styles.grow}
									/>
									<Button
										label="Cancel"
										variant="quiet"
										onPress={() => setEditing(null)}
									/>
								</View>
							</View>
						) : (
							<>
								<View style={styles.head}>
									<View style={styles.grow}>
										<Text style={text.bodyStrong}>{c.name}</Text>
										<Text style={text.caption}>{photos(c.photoCount)}</Text>
									</View>
									<Move
										glyph="↑"
										label={`Move ${c.name} up`}
										disabled={i === 0 || reorder.isPending}
										onPress={() => reorder.mutate(moveId(ids, c.id, -1))}
									/>
									<Move
										glyph="↓"
										label={`Move ${c.name} down`}
										disabled={i === ids.length - 1 || reorder.isPending}
										onPress={() => reorder.mutate(moveId(ids, c.id, 1))}
									/>
								</View>
								<View style={styles.actions}>
									<Button
										label="Rename"
										variant="secondary"
										onPress={() => {
											rename.reset();
											setEditing({ id: c.id, name: c.name });
										}}
										style={styles.grow}
									/>
									<Button
										label="Delete"
										variant="quiet"
										onPress={() => {
											remove.reset();
											setTarget(c);
										}}
									/>
								</View>
							</>
						)}
					</View>
				))}
			</View>
			<ConfirmDialog
				open={target !== null}
				title={`Delete ${target?.name ?? "category"}?`}
				confirmLabel="Delete"
				busy={remove.isPending}
				error={remove.isError ? errorText(remove.error) : null}
				onConfirm={() => target && remove.mutate(target.id)}
				onCancel={() => setTarget(null)}
			>
				{target?.photoCount
					? `This also deletes its ${photos(target.photoCount)}. It can’t be undone.`
					: "It has no photos. It can’t be undone."}
			</ConfirmDialog>
		</FullModal>
	);
}

function Move({
	glyph,
	label,
	disabled,
	onPress,
}: {
	glyph: string;
	label: string;
	disabled: boolean;
	onPress: () => void;
}) {
	return (
		<PressableScale
			onPress={onPress}
			disabled={disabled}
			style={[styles.move, disabled && styles.off]}
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled }}
		>
			<Text style={styles.moveGlyph}>{glyph}</Text>
		</PressableScale>
	);
}

const styles = StyleSheet.create({
	add: { gap: space[3] },
	error: { ...text.body, color: color.error },
	item: {
		gap: space[3],
		paddingVertical: space[4],
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: color.line,
	},
	head: { flexDirection: "row", alignItems: "center", gap: space[2] },
	edit: { gap: space[3] },
	actions: { flexDirection: "row", gap: space[2] },
	grow: { flex: 1, minWidth: 0 },
	move: {
		width: MIN_TOUCH,
		height: MIN_TOUCH,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: color.lineStrong,
	},
	off: { opacity: 0.35 },
	moveGlyph: { color: color.ink, fontSize: 18 },
});

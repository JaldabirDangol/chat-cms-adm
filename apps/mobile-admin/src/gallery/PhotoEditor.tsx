/**
 * One gallery photo (docs/api/gallery-v1.md): caption, link, who sees it, category,
 * delete. Same rules and texts as the web inbox's GalleryManager and AudienceDialog.
 */
import {
	deleteGalleryPhoto,
	moveGalleryPhoto,
	searchCustomers,
	setGalleryAudience,
	setGalleryCaption,
	setGalleryLink,
} from "@lqz/chat-core/api/endpoints";
import {
	type CustomerSummary,
	type GalleryAudience,
	type GalleryCategory,
	type GalleryPhoto,
	MAX_GALLERY_CAPTION,
	MAX_GALLERY_LINK_TEXT,
	MAX_GALLERY_LINK_URL,
	MAX_GALLERY_VIEWERS,
} from "@lqz/chat-core/api/schemas";
import { useHaptics } from "@lqz/mobile-kit";
import { attachmentSource } from "@lqz/mobile-kit/chat";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { Button, ConfirmDialog } from "@lqz/mobile-kit/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { type ReactNode, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useInbox } from "../inbox/InboxProvider";
import { inboxKeys } from "../inbox/inboxQueries";
import { errorText } from "../lib/errors";
import { audienceLabel } from "../lib/gallery";
import { parseLinkDraft, sameLink } from "../lib/galleryLink";
import { Chips } from "../ui/Chips";
import { Field } from "../ui/Field";
import { FullModal } from "../ui/FullModal";

type Props = {
	categories: readonly GalleryCategory[];
	onClose: () => void;
	/** The gallery changed on the server: reload the lists. */
	onChanged: () => Promise<unknown>;
};

export function PhotoEditor({
	photo,
	...props
}: Props & { photo: GalleryPhoto | null }) {
	return (
		<FullModal open={photo !== null} title="Photo" onClose={props.onClose}>
			{photo ? <Editor key={photo.id} initial={photo} {...props} /> : null}
		</FullModal>
	);
}

function Editor({
	initial,
	categories,
	onClose,
	onChanged,
}: Props & { initial: GalleryPhoto }) {
	const haptics = useHaptics();
	const [photo, setPhoto] = useState(initial);
	const [caption, setCaption] = useState(initial.caption ?? "");
	const [linkText, setLinkText] = useState(initial.link?.text ?? "");
	const [linkUrl, setLinkUrl] = useState(initial.link?.url ?? "");
	const [linkError, setLinkError] = useState<string | null>(null);
	const [confirm, setConfirm] = useState(false);

	const onSuccess = (next: GalleryPhoto) => {
		setPhoto(next);
		haptics.play("commit");
		return onChanged();
	};
	const onError = () => haptics.play("error");
	const details = useMutation({
		mutationFn: async (link: GalleryPhoto["link"]) => {
			let next = photo;
			if (caption.trim() !== (photo.caption ?? "")) {
				next = await setGalleryCaption(photo.id, caption.trim() || null);
				// Kept even if the link fails next: the caption is already saved.
				setPhoto(next);
			}
			if (!sameLink(link, photo.link)) {
				next = await setGalleryLink(photo.id, link);
			}
			return next;
		},
		onSuccess,
		onError: () => {
			onError();
			void onChanged();
		},
	});
	const move = useMutation({
		mutationFn: (categoryId: string) => moveGalleryPhoto(photo.id, categoryId),
		onSuccess,
		onError,
	});
	const remove = useMutation({
		mutationFn: () => deleteGalleryPhoto(photo.id),
		onSuccess: async () => {
			haptics.play("commit");
			setConfirm(false);
			onClose();
			await onChanged();
		},
		onError,
	});

	const dirty =
		caption.trim() !== (photo.caption ?? "") ||
		linkText.trim() !== (photo.link?.text ?? "") ||
		linkUrl.trim() !== (photo.link?.url ?? "");
	const saveDetails = () => {
		const draft = parseLinkDraft(linkText, linkUrl);
		if ("error" in draft) {
			setLinkError(draft.error);
			return;
		}
		setLinkError(null);
		// Show the address as it is saved ("example.com" → "https://example.com").
		setLinkUrl(draft.link?.url ?? "");
		details.mutate(draft.link);
	};
	const detailsError =
		linkError ?? (details.isError ? errorText(details.error) : null);

	return (
		<>
			<Image
				source={attachmentSource(photo)}
				style={styles.image}
				contentFit="contain"
				transition={160}
				accessible
				accessibilityLabel={photo.caption ?? "Gallery photo"}
			/>
			<Section title="Text and link">
				<Field
					label="Text under the photo"
					value={caption}
					onChangeText={setCaption}
					maxLength={MAX_GALLERY_CAPTION}
					multiline
					placeholder="Optional"
				/>
				<Field
					label="Link text"
					value={linkText}
					onChangeText={setLinkText}
					maxLength={MAX_GALLERY_LINK_TEXT}
					placeholder="What customers see (optional)"
				/>
				<Field
					label="Link address"
					value={linkUrl}
					onChangeText={setLinkUrl}
					maxLength={MAX_GALLERY_LINK_URL}
					autoCapitalize="none"
					autoCorrect={false}
					keyboardType="url"
					placeholder="https://"
				/>
				<ErrorLine>{detailsError}</ErrorLine>
				<Button
					label={dirty ? "Save text and link" : "Saved"}
					busy={details.isPending}
					disabled={!dirty}
					onPress={saveDetails}
				/>
			</Section>
			<Section title={`Who can see it: ${audienceLabel(photo)}`}>
				<Audience photo={photo} onSaved={onSuccess} />
			</Section>
			{categories.length > 1 ? (
				<Section title="Category">
					<View style={styles.bleed}>
						<Chips
							label="Category of this photo"
							items={categories.map((c) => ({ key: c.id, label: c.name }))}
							selected={move.isPending ? move.variables : photo.categoryId}
							onSelect={(id) => {
								if (!move.isPending) move.mutate(id);
							}}
						/>
					</View>
					<ErrorLine>{move.isError ? errorText(move.error) : null}</ErrorLine>
				</Section>
			) : null}
			<Button
				label="Delete photo"
				variant="danger"
				onPress={() => {
					remove.reset();
					setConfirm(true);
				}}
			/>
			<ConfirmDialog
				open={confirm}
				title="Delete this photo?"
				confirmLabel="Delete"
				busy={remove.isPending}
				error={remove.isError ? errorText(remove.error) : null}
				onConfirm={() => remove.mutate()}
				onCancel={() => setConfirm(false)}
			>
				Customers can’t see it any more. It can’t be undone.
			</ConfirmDialog>
		</>
	);
}

function Audience({
	photo,
	onSaved,
}: {
	photo: GalleryPhoto;
	onSaved: (photo: GalleryPhoto) => Promise<unknown>;
}) {
	const { user } = useInbox();
	const haptics = useHaptics();
	const [audience, setAudience] = useState<GalleryAudience>(photo.audience);
	const [picked, setPicked] = useState<CustomerSummary[]>(photo.viewers ?? []);
	const [search, setSearch] = useState("");
	const [q, setQ] = useState("");
	useEffect(() => {
		const t = setTimeout(() => setQ(search.trim()), 250);
		return () => clearTimeout(t);
	}, [search]);
	const results = useQuery({
		queryKey: inboxKeys.customerSearch(user.id, q),
		queryFn: ({ signal }) => searchCustomers(q, signal),
		enabled: audience === "selected",
		staleTime: 30_000,
	});
	const save = useMutation({
		mutationFn: () =>
			setGalleryAudience(
				photo.id,
				audience,
				picked.map((c) => c.id),
			),
		onSuccess: onSaved,
		onError: () => haptics.play("error"),
	});

	const ids = new Set(picked.map((c) => c.id));
	const full = picked.length >= MAX_GALLERY_VIEWERS;
	const toggle = (c: CustomerSummary) => {
		haptics.play("select");
		setPicked((p) =>
			p.some((x) => x.id === c.id) ? p.filter((x) => x.id !== c.id) : [...p, c],
		);
	};
	const before = (photo.viewers ?? []).map((v) => v.id);
	const dirty =
		audience !== photo.audience ||
		(audience === "selected" &&
			(before.length !== ids.size || before.some((id) => !ids.has(id))));
	const others = (results.data ?? []).filter((c) => !ids.has(c.id));

	return (
		<>
			<View style={styles.bleed}>
				<Chips
					label="Who can see this photo"
					items={[
						{ key: "all", label: "Everyone" },
						{ key: "selected", label: "Selected customers" },
					]}
					selected={audience}
					onSelect={(k) => setAudience(k === "all" ? "all" : "selected")}
				/>
			</View>
			{audience === "selected" ? (
				<>
					<Field
						label="Find customers"
						value={search}
						onChangeText={setSearch}
						maxLength={100}
						autoCapitalize="none"
						autoCorrect={false}
						placeholder="Name or email"
					/>
					{picked.map((c) => (
						<CustomerRow key={c.id} customer={c} on onPress={() => toggle(c)} />
					))}
					{others.map((c) => (
						<CustomerRow
							key={c.id}
							customer={c}
							on={false}
							disabled={full}
							onPress={() => toggle(c)}
						/>
					))}
					{results.isError ? (
						<ErrorLine>{errorText(results.error)}</ErrorLine>
					) : results.data?.length === 0 ? (
						<Text style={styles.muted}>No customers found.</Text>
					) : null}
					{picked.length === 0 ? (
						<Text style={styles.muted}>Pick at least one customer.</Text>
					) : full ? (
						<Text style={styles.muted}>
							A photo can be shown to up to {MAX_GALLERY_VIEWERS} customers.
						</Text>
					) : null}
				</>
			) : null}
			<ErrorLine>{save.isError ? errorText(save.error) : null}</ErrorLine>
			{dirty ? (
				<Button
					label="Save who can see it"
					busy={save.isPending}
					disabled={audience === "selected" && picked.length === 0}
					onPress={() => save.mutate()}
				/>
			) : null}
		</>
	);
}

function CustomerRow({
	customer: c,
	on,
	disabled = false,
	onPress,
}: {
	customer: CustomerSummary;
	on: boolean;
	disabled?: boolean;
	onPress: () => void;
}) {
	return (
		<Pressable
			onPress={onPress}
			disabled={disabled}
			style={[styles.customer, disabled && styles.off]}
			accessibilityRole="checkbox"
			accessibilityState={{ checked: on, disabled }}
			accessibilityLabel={`${c.name}, ${c.email}`}
		>
			<View style={styles.grow}>
				<Text style={text.body} numberOfLines={1}>
					{c.name}
				</Text>
				<Text style={text.caption} numberOfLines={1}>
					{c.email}
				</Text>
			</View>
			<View style={[styles.check, on && styles.checked]}>
				{on ? <Text style={styles.tick}>✓</Text> : null}
			</View>
		</Pressable>
	);
}

function ErrorLine({ children }: { children: string | null }) {
	return children ? (
		<Text style={styles.error} accessibilityLiveRegion="polite">
			{children}
		</Text>
	) : null;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<View style={styles.section}>
			<Text style={text.bodyStrong} accessibilityRole="header">
				{title}
			</Text>
			{children}
		</View>
	);
}

const styles = StyleSheet.create({
	image: {
		width: "100%",
		height: 260,
		borderRadius: radius.lg,
		backgroundColor: color.surface,
	},
	section: { gap: space[3] },
	// Chips bring their own side padding; line them up with the fields.
	bleed: { marginHorizontal: -space[4], marginVertical: -space[2] },
	muted: { ...text.body, fontSize: 14, color: color.ink2 },
	error: { ...text.body, color: color.error },
	customer: {
		minHeight: MIN_TOUCH + 8,
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
	},
	grow: { flex: 1, minWidth: 0 },
	off: { opacity: 0.4 },
	check: {
		width: 24,
		height: 24,
		borderRadius: radius.sm,
		borderWidth: 1,
		borderColor: color.lineStrong,
		alignItems: "center",
		justifyContent: "center",
	},
	checked: { backgroundColor: color.accent, borderColor: color.accent },
	tick: { color: color.bg, fontSize: 15, lineHeight: 18 },
});

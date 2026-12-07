/**
 * Gallery manager (plan §7b, docs/api/gallery-v1.md): pick a category, upload several
 * photos from the phone with progress each, tap a photo to edit its text, link, audience
 * or category or delete it, and manage the categories.
 */
import type { GalleryPhoto } from "@lqz/chat-core/api/schemas";
import { useHaptics } from "@lqz/mobile-kit";
import { attachmentSource } from "@lqz/mobile-kit/chat";
import { PressableScale } from "@lqz/mobile-kit/motion";
import {
	color,
	MIN_TOUCH,
	radius,
	space,
	text,
	withAlpha,
} from "@lqz/mobile-kit/theme";
import { Button, StateView } from "@lqz/mobile-kit/ui";
import {
	useInfiniteQuery,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { Image } from "expo-image";
import { useMemo, useState } from "react";
import {
	ActivityIndicator,
	FlatList,
	RefreshControl,
	StyleSheet,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import { Categories } from "../../../gallery/Categories";
import { PhotoEditor } from "../../../gallery/PhotoEditor";
import { UploadStrip } from "../../../gallery/UploadStrip";
import { useGalleryUploads } from "../../../gallery/useGalleryUploads";
import { useInbox } from "../../../inbox/InboxProvider";
import {
	galleryCategoriesQuery,
	galleryPhotosQuery,
	inboxKeys,
} from "../../../inbox/inboxQueries";
import { errorText } from "../../../lib/errors";
import { audienceLabel } from "../../../lib/gallery";
import { Chips } from "../../../ui/Chips";
import { ScreenHeader } from "../../../ui/ScreenHeader";

const COLUMNS = 3;
const GAP = space[1];

export default function GalleryScreen() {
	const { user } = useInbox();
	const uid = user.id;
	const qc = useQueryClient();
	const haptics = useHaptics();
	const { width } = useWindowDimensions();
	const [chosen, setChosen] = useState<string | null>(null);
	const [managing, setManaging] = useState(false);
	const [editing, setEditing] = useState<GalleryPhoto | null>(null);
	const [refreshing, setRefreshing] = useState(false);

	const categories = useQuery(galleryCategoriesQuery(uid));
	const list = categories.data ?? [];
	// The chosen category may have been deleted (here or on the web): use the first.
	const category = list.find((c) => c.id === chosen) ?? list[0] ?? null;
	const photos = useInfiniteQuery({
		...galleryPhotosQuery(uid, category?.id ?? ""),
		enabled: category !== null,
	});
	const items = useMemo(
		() => photos.data?.pages.flatMap((p) => p.photos) ?? [],
		[photos.data],
	);

	const reload = () =>
		qc.invalidateQueries({ queryKey: inboxKeys.gallery(uid) });
	const uploads = useGalleryUploads(() => void reload());
	const refresh = async () => {
		setRefreshing(true);
		haptics.play("threshold");
		try {
			await reload();
		} finally {
			setRefreshing(false);
		}
	};

	const cell = Math.floor(
		(width - space[4] * 2 - GAP * (COLUMNS - 1)) / COLUMNS,
	);

	return (
		<View style={styles.screen}>
			<ScreenHeader
				title="Gallery"
				trailing={
					categories.data ? (
						<PressableScale
							onPress={() => setManaging(true)}
							style={styles.manage}
							accessibilityRole="button"
							accessibilityLabel="Manage categories"
						>
							<Text style={styles.manageText}>Categories</Text>
						</PressableScale>
					) : null
				}
			/>
			{categories.isPending ? (
				<StateView kind="loading" title="Loading the gallery" />
			) : categories.isError && !categories.data ? (
				<StateView
					kind="error"
					title="Couldn’t load the gallery"
					message={errorText(categories.error)}
					onRetry={() => void categories.refetch()}
				/>
			) : !category ? (
				<StateView
					kind="empty"
					title="No categories yet"
					message="Add a category first, then upload photos into it."
					onRetry={() => setManaging(true)}
					retryLabel="Add a category"
				/>
			) : (
				<>
					<Chips
						label="Gallery categories"
						items={list.map((c) => ({
							key: c.id,
							label: `${c.name} · ${c.photoCount}`,
						}))}
						selected={category.id}
						onSelect={setChosen}
					/>
					<View style={styles.upload}>
						<Button
							label="Upload photos"
							onPress={() => void uploads.pick(category.id)}
							accessibilityHint={`Adds photos from your phone to ${category.name}`}
						/>
						{uploads.notice ? (
							<Text style={styles.notice} accessibilityLiveRegion="polite">
								{uploads.notice}
							</Text>
						) : null}
					</View>
					<UploadStrip
						uploads={uploads.uploads}
						onRetry={uploads.retry}
						onRemove={uploads.remove}
					/>
					{photos.isPending ? (
						<StateView kind="loading" title="Loading photos" />
					) : photos.isError && items.length === 0 ? (
						<StateView
							kind="error"
							title="Couldn’t load the photos"
							message={errorText(photos.error)}
							onRetry={() => void photos.refetch()}
						/>
					) : (
						<FlatList
							data={items}
							keyExtractor={(p) => p.id}
							numColumns={COLUMNS}
							columnWrapperStyle={styles.columns}
							contentContainerStyle={styles.grid}
							renderItem={({ item }) => (
								<PressableScale
									onPress={() => setEditing(item)}
									accessibilityRole="button"
									accessibilityLabel={`${item.caption ?? "Photo"}. Seen by ${audienceLabel(item)}. Edit`}
								>
									<Image
										source={attachmentSource(item)}
										style={[styles.photo, { width: cell, height: cell }]}
										contentFit="cover"
										transition={160}
										recyclingKey={item.id}
									/>
									{item.audience === "selected" ? (
										<Text style={styles.audience} numberOfLines={1}>
											{audienceLabel(item)}
										</Text>
									) : null}
								</PressableScale>
							)}
							onEndReachedThreshold={0.5}
							onEndReached={() => {
								if (
									photos.hasNextPage &&
									!photos.isFetchingNextPage &&
									!photos.isFetchNextPageError
								) {
									void photos.fetchNextPage();
								}
							}}
							ListEmptyComponent={
								<StateView kind="empty" title="No photos in this category" />
							}
							ListFooterComponent={
								photos.isFetchingNextPage ? (
									<ActivityIndicator color={color.ink2} style={styles.more} />
								) : photos.isFetchNextPageError ? (
									<Button
										label="Load more"
										variant="secondary"
										onPress={() => void photos.fetchNextPage()}
									/>
								) : undefined
							}
							refreshControl={
								<RefreshControl
									refreshing={refreshing}
									onRefresh={() => void refresh()}
									tintColor={color.accent}
									colors={[color.accent]}
									progressBackgroundColor={color.bg2}
								/>
							}
						/>
					)}
				</>
			)}
			<Categories
				open={managing}
				categories={list}
				onClose={() => setManaging(false)}
				onChanged={reload}
			/>
			<PhotoEditor
				photo={editing}
				categories={list}
				onClose={() => setEditing(null)}
				onChanged={reload}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	manage: {
		minHeight: MIN_TOUCH,
		justifyContent: "center",
		paddingHorizontal: space[2],
	},
	manageText: { ...text.bodyStrong, color: color.accent },
	upload: {
		gap: space[2],
		paddingHorizontal: space[4],
		paddingBottom: space[3],
	},
	notice: { ...text.body, fontSize: 14, color: color.warning },
	grid: {
		flexGrow: 1,
		gap: GAP,
		paddingHorizontal: space[4],
		paddingBottom: space[6],
	},
	columns: { gap: GAP },
	photo: { borderRadius: radius.sm, backgroundColor: color.surface },
	audience: {
		...text.caption,
		position: "absolute",
		left: 4,
		right: 4,
		bottom: 4,
		paddingHorizontal: 6,
		paddingVertical: 2,
		borderRadius: radius.sm,
		overflow: "hidden",
		color: color.accent,
		backgroundColor: withAlpha(color.bg, 0.85),
	},
	more: { margin: space[4] },
});

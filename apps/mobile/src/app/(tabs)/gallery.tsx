/**
 * Gallery (docs/api/gallery-v1.md, plan §7): the team's photos by category, read-only.
 * Signed-in only; hidden ("selected customers") photos never reach this customer (the API
 * leaves them out). Images load from the API with the bearer header.
 */
import { getGallery, listGalleryPhotos } from "@lqz/chat-core/api/endpoints";
import { type GalleryPhoto, isWebUrl } from "@lqz/chat-core/api/schemas";
import { useHaptics } from "@lqz/mobile-kit";
import { attachmentSource } from "@lqz/mobile-kit/chat";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { StateView } from "@lqz/mobile-kit/ui";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useMemo, useState } from "react";
import {
	ActivityIndicator,
	FlatList,
	Linking,
	Modal,
	RefreshControl,
	ScrollView,
	StyleSheet,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSite } from "../../content/useContent";
import { Chips } from "../../ui/Chips";
import { ScreenHeader } from "../../ui/ScreenHeader";

const galleryKeys = {
	categories: ["gallery", "categories"] as const,
	photos: (category: string | null) => ["gallery", "photos", category] as const,
};
const ALL = "all";

export default function GalleryScreen() {
	const { site } = useSite();
	const categories = useQuery({
		queryKey: galleryKeys.categories,
		queryFn: ({ signal }) => getGallery(signal),
		staleTime: 60_000,
	});
	const [selected, setSelected] = useState(ALL);
	const list = categories.data ?? [];
	const visible = list.filter((c) => c.photoCount > 0);
	const active = visible.find((c) => c.id === selected) ?? null;
	const total = list.reduce((n, c) => n + c.photoCount, 0);

	return (
		<View style={styles.screen}>
			<ScreenHeader
				title={site?.gallery.heading ?? "Gallery"}
				subtitle={site?.gallery.lead}
			/>
			{categories.isPending ? (
				<StateView kind="loading" title="Loading the gallery" />
			) : categories.isError ? (
				<StateView
					kind="error"
					title="Couldn’t load the gallery"
					message="Check your connection and try again."
					onRetry={() => void categories.refetch()}
				/>
			) : total === 0 ? (
				<StateView
					kind="empty"
					title="No photos yet"
					message={site?.gallery.empty ?? null}
					onRetry={() => void categories.refetch()}
					retryLabel="Refresh"
				/>
			) : (
				<>
					<Chips
						label="Categories"
						items={[
							{ key: ALL, label: `All · ${total}` },
							...visible.map((c) => ({
								key: c.id,
								label: `${c.name} · ${c.photoCount}`,
							})),
						]}
						selected={active?.id ?? ALL}
						onSelect={setSelected}
					/>
					<PhotoGrid
						key={active?.id ?? ALL}
						categoryId={active?.id ?? null}
						onRefreshCategories={() => void categories.refetch()}
					/>
				</>
			)}
		</View>
	);
}

function PhotoGrid({
	categoryId,
	onRefreshCategories,
}: {
	categoryId: string | null;
	onRefreshCategories: () => void;
}) {
	const { width } = useWindowDimensions();
	const columns = width >= 700 ? 4 : 3;
	const gap = space[1];
	const size = Math.floor(
		(width - space[4] * 2 - gap * (columns - 1)) / columns,
	);
	const photos = useInfiniteQuery({
		queryKey: galleryKeys.photos(categoryId),
		queryFn: ({ pageParam, signal }) =>
			listGalleryPhotos({ categoryId, cursor: pageParam, limit: 30 }, signal),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.nextCursor,
		staleTime: 60_000,
	});
	const items = useMemo(
		() => photos.data?.pages.flatMap((p) => p.photos) ?? [],
		[photos.data],
	);
	const [open, setOpen] = useState<GalleryPhoto | null>(null);
	const [refreshing, setRefreshing] = useState(false);

	if (photos.isPending)
		return <StateView kind="loading" title="Loading photos" />;
	if (photos.isError && items.length === 0) {
		return (
			<StateView
				kind="error"
				title="Couldn’t load the photos"
				onRetry={() => void photos.refetch()}
			/>
		);
	}

	return (
		<>
			<FlatList
				data={items}
				keyExtractor={(p) => p.id}
				numColumns={columns}
				columnWrapperStyle={{ gap }}
				contentContainerStyle={[styles.grid, { gap }]}
				renderItem={({ item }) => (
					<PressableScale
						onPress={() => setOpen(item)}
						accessibilityRole="imagebutton"
						accessibilityLabel={item.caption ?? "Photo"}
						style={{ width: size, height: size }}
					>
						<Image
							source={attachmentSource(item)}
							style={[styles.cell, { width: size, height: size }]}
							contentFit="cover"
							transition={200}
							recyclingKey={item.id}
						/>
					</PressableScale>
				)}
				onEndReached={() => {
					if (photos.hasNextPage && !photos.isFetchingNextPage) {
						void photos.fetchNextPage();
					}
				}}
				onEndReachedThreshold={0.6}
				refreshControl={
					<RefreshControl
						refreshing={refreshing}
						tintColor={color.accent}
						colors={[color.accent]}
						progressBackgroundColor={color.surface}
						onRefresh={async () => {
							setRefreshing(true);
							onRefreshCategories();
							await photos.refetch();
							setRefreshing(false);
						}}
					/>
				}
				ListFooterComponent={
					photos.isFetchingNextPage ? (
						<ActivityIndicator color={color.ink2} style={styles.more} />
					) : photos.isFetchNextPageError ? (
						<Text
							style={styles.moreError}
							onPress={() => void photos.fetchNextPage()}
							accessibilityRole="button"
						>
							Couldn’t load more — tap to try again
						</Text>
					) : undefined
				}
			/>
			<PhotoViewer photo={open} onClose={() => setOpen(null)} />
		</>
	);
}

/** Full-screen photo with its caption and link. Back or "Close" dismisses it. */
function PhotoViewer({
	photo,
	onClose,
}: {
	photo: GalleryPhoto | null;
	onClose: () => void;
}) {
	const insets = useSafeAreaInsets();
	const haptics = useHaptics();
	const close = () => {
		haptics.play("dismiss");
		onClose();
	};
	const link = photo?.link && isWebUrl(photo.link.url) ? photo.link : null;
	return (
		<Modal
			visible={photo !== null}
			animationType="fade"
			transparent
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={close}
		>
			<View style={styles.viewer}>
				{photo ? (
					<>
						<Image
							source={attachmentSource(photo)}
							style={styles.full}
							contentFit="contain"
							transition={200}
							accessibilityLabel={photo.caption ?? "Photo"}
						/>
						<ScrollView
							style={[styles.info, { paddingBottom: insets.bottom + space[3] }]}
							contentContainerStyle={styles.infoContent}
						>
							{photo.caption ? (
								<Text style={styles.caption}>{photo.caption}</Text>
							) : null}
							{link ? (
								<Text
									style={styles.link}
									accessibilityRole="link"
									onPress={() => void Linking.openURL(link.url)}
								>
									{link.text} ↗
								</Text>
							) : null}
						</ScrollView>
					</>
				) : null}
				<PressableScale
					style={[styles.close, { top: insets.top + space[2] }]}
					onPress={close}
					accessibilityRole="button"
					accessibilityLabel="Close photo"
				>
					<Text style={styles.closeText}>Close</Text>
				</PressableScale>
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	grid: { paddingHorizontal: space[4], paddingBottom: space[6] },
	cell: { borderRadius: radius.sm, backgroundColor: color.surface },
	more: { margin: space[4] },
	moreError: {
		...text.body,
		color: color.ink2,
		textAlign: "center",
		padding: space[4],
	},
	viewer: { flex: 1, backgroundColor: "rgba(8, 5, 12, 0.97)" },
	full: { flex: 1 },
	info: { flexGrow: 0, maxHeight: "35%" },
	infoContent: {
		paddingHorizontal: space[5],
		paddingTop: space[3],
		gap: space[2],
	},
	caption: { ...text.body },
	link: { ...text.bodyStrong, color: color.accent2 },
	close: {
		position: "absolute",
		right: space[3],
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[4],
		borderRadius: radius.full,
		justifyContent: "center",
		backgroundColor: "rgba(20, 14, 29, 0.8)",
		borderWidth: 1,
		borderColor: color.lineStrong,
	},
	closeText: { ...text.bodyStrong },
});

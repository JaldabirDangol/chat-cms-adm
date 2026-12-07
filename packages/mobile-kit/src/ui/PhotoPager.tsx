import { type ReactNode, useState } from "react";
import {
	FlatList,
	Modal,
	StyleSheet,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PressableScale } from "../motion/PressableScale";
import { useHaptics } from "../provider";
import { color, MIN_TOUCH, radius, space, text } from "../theme/tokens";
import { pageAt } from "./pageAt";

export type PhotoPagerProps<T extends { id: string }> = {
	photos: readonly T[];
	/** The photo to open with, or null when closed. */
	openId: string | null;
	onClose: () => void;
	/** The picture itself; fill the given style (whole page, "contain"). */
	renderPhoto: (photo: T) => ReactNode;
	/** Caption or link below the current photo. */
	renderInfo?: (photo: T) => ReactNode;
	/** How many there are in all, when more than `photos` can still be loaded. */
	total?: number;
	/** Swiped close to the last loaded photo: load more. */
	onNearEnd?: () => void;
};

/**
 * Photos full screen, one per page: swipe left or right for the next or previous one.
 * Back or "Close" dismisses it. Used by the gallery and the chat thread.
 */
export function PhotoPager<T extends { id: string }>(
	props: PhotoPagerProps<T>,
) {
	const { photos, openId, onClose } = props;
	const haptics = useHaptics();
	const start = photos.findIndex((p) => p.id === openId);
	const close = () => {
		haptics.play("dismiss");
		onClose();
	};
	return (
		<Modal
			visible={start >= 0}
			animationType="fade"
			transparent
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={close}
		>
			{start >= 0 ? (
				<Pages key={openId} {...props} start={start} close={close} />
			) : null}
		</Modal>
	);
}

function Pages<T extends { id: string }>({
	photos,
	start,
	close,
	renderPhoto,
	renderInfo,
	total,
	onNearEnd,
}: PhotoPagerProps<T> & { start: number; close: () => void }) {
	const insets = useSafeAreaInsets();
	const { width } = useWindowDimensions();
	const [index, setIndex] = useState(start);
	const current = photos[index];
	const count = Math.max(total ?? 0, photos.length);
	const info = current ? renderInfo?.(current) : null;

	return (
		<View style={styles.viewer}>
			<FlatList
				// Rotation changes the page width: start again at the current photo.
				key={width}
				data={photos}
				keyExtractor={(p) => p.id}
				renderItem={({ item }) => (
					<View style={[styles.page, { width }]}>{renderPhoto(item)}</View>
				)}
				horizontal
				pagingEnabled
				showsHorizontalScrollIndicator={false}
				style={styles.pages}
				initialScrollIndex={index}
				getItemLayout={(_, i) => ({
					length: width,
					offset: width * i,
					index: i,
				})}
				initialNumToRender={1}
				windowSize={3}
				scrollEventThrottle={32}
				onScroll={(e) =>
					setIndex(pageAt(e.nativeEvent.contentOffset.x, width, photos.length))
				}
				onEndReached={onNearEnd}
				onEndReachedThreshold={2}
			/>
			{info ? (
				// Over the photo, not below it: a caption that comes and goes must not resize
				// the pager in the middle of a swipe.
				<View
					style={[styles.info, { paddingBottom: insets.bottom + space[3] }]}
					pointerEvents="box-none"
				>
					{info}
				</View>
			) : null}
			<View
				style={[styles.bar, { top: insets.top + space[2] }]}
				pointerEvents="box-none"
			>
				{count > 1 ? (
					<Text
						style={styles.count}
						accessibilityLabel={`Photo ${index + 1} of ${count}`}
						accessibilityLiveRegion="polite"
					>
						{index + 1} / {count}
					</Text>
				) : (
					<View />
				)}
				<PressableScale
					style={styles.close}
					onPress={close}
					accessibilityRole="button"
					accessibilityLabel="Close photo"
				>
					<Text style={text.bodyStrong}>Close</Text>
				</PressableScale>
			</View>
		</View>
	);
}

const pill = {
	borderRadius: radius.full,
	backgroundColor: "rgba(20, 14, 29, 0.8)",
	borderWidth: 1,
	borderColor: color.lineStrong,
} as const;

const styles = StyleSheet.create({
	viewer: { flex: 1, backgroundColor: "rgba(8, 5, 12, 0.97)" },
	pages: { flex: 1 },
	page: { height: "100%" },
	info: {
		position: "absolute",
		left: 0,
		right: 0,
		bottom: 0,
		backgroundColor: "rgba(8, 5, 12, 0.8)",
	},
	bar: {
		position: "absolute",
		left: space[3],
		right: space[3],
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
	},
	count: {
		...text.caption,
		...pill,
		color: color.ink,
		paddingHorizontal: space[3],
		paddingVertical: space[1],
		overflow: "hidden",
	},
	close: {
		...pill,
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[4],
		justifyContent: "center",
	},
});

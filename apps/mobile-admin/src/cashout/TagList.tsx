import type { PayoutTag } from "@lqz/chat-core/api/schemas";
import { avatarSource } from "@lqz/mobile-kit/chat";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * A player's payout tags for the team: the tag name, large and selectable, and its image
 * (a QR code or screenshot is unreadable as a thumbnail, so tapping opens it full screen).
 */
export function TagList({ tags }: { tags: readonly PayoutTag[] }) {
	const [viewing, setViewing] = useState<PayoutTag | null>(null);
	const insets = useSafeAreaInsets();
	if (tags.length === 0) {
		return <Text style={styles.none}>No payout tag yet</Text>;
	}
	return (
		<View style={styles.list}>
			{tags.map((t) => (
				<View key={t.id} style={styles.tag}>
					<Text style={styles.name} selectable numberOfLines={2}>
						{t.name}
					</Text>
					{t.imageUrl ? (
						<PressableScale
							onPress={() => setViewing(t)}
							style={styles.viewBtn}
							accessibilityRole="button"
							accessibilityLabel={`Open the image for ${t.name}`}
						>
							<Image
								source={avatarSource(t.imageUrl)}
								style={styles.thumb}
								accessibilityIgnoresInvertColors
								accessible={false}
							/>
							<View style={styles.zoom}>
								<SymbolView
									name={{
										ios: "arrow.up.left.and.arrow.down.right",
										android: "open_in_full",
									}}
									size={12}
									tintColor={color.bg}
								/>
							</View>
						</PressableScale>
					) : null}
				</View>
			))}
			<Modal
				visible={viewing !== null}
				transparent
				animationType="fade"
				statusBarTranslucent
				navigationBarTranslucent
				onRequestClose={() => setViewing(null)}
			>
				<Pressable
					style={styles.viewer}
					onPress={() => setViewing(null)}
					accessibilityRole="button"
					accessibilityLabel="Close image"
				>
					{viewing?.imageUrl ? (
						<Image
							source={avatarSource(viewing.imageUrl)}
							style={styles.full}
							resizeMode="contain"
							accessibilityIgnoresInvertColors
							accessible={false}
						/>
					) : null}
					<View style={[styles.caption, { paddingBottom: insets.bottom + space[4] }]}>
						<Text style={text.bodyStrong} selectable>
							{viewing?.name}
						</Text>
						<Text style={text.caption}>Tap anywhere to close</Text>
					</View>
				</Pressable>
			</Modal>
		</View>
	);
}

const styles = StyleSheet.create({
	none: { ...text.caption, color: color.ink2 },
	list: { gap: space[2] },
	tag: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space[3],
		minHeight: MIN_TOUCH + 8,
		paddingVertical: space[2],
		paddingLeft: space[3],
		paddingRight: space[2],
		borderRadius: radius.md,
		backgroundColor: color.bg,
	},
	name: { ...text.bodyStrong, fontSize: 17, flex: 1 },
	viewBtn: { borderRadius: radius.md, overflow: "hidden" },
	thumb: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: color.surface2 },
	zoom: {
		position: "absolute",
		right: 4,
		bottom: 4,
		width: 22,
		height: 22,
		borderRadius: 11,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: color.accent,
	},
	viewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.94)", justifyContent: "center" },
	full: { width: "100%", height: "78%" },
	caption: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", gap: 2, paddingTop: space[3] },
});

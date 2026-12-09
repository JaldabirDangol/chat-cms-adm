import { MAX_PAYOUT_TAGS } from "@lqz/chat-core/api/schemas";
import { payoutTagsQuery } from "@lqz/chat-core/chat/queries";
import { avatarSource } from "@lqz/mobile-kit/chat";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, radius, space, text, withAlpha } from "@lqz/mobile-kit/theme";
import { useQuery } from "@tanstack/react-query";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { PayoutTagsSheet } from "./PayoutTagsSheet";

/** Payout tags on the Account page: the names saved now; tap to add or change them. */
export function PayoutTagsCard({ userId }: { userId: string }) {
	const tags = useQuery(payoutTagsQuery(userId));
	const [open, setOpen] = useState(false);
	const names = tags.data?.map((t) => t.name) ?? [];
	return (
		<>
			<PressableScale
				style={[styles.card, names.length > 0 && styles.filled]}
				onPress={() => setOpen(true)}
				accessibilityRole="button"
				accessibilityLabel={
					names.length ? `Payout tags: ${names.join(", ")}` : "Add a payout tag"
				}
				accessibilityHint="Opens your payout tags"
			>
				<View style={styles.icon}>
					<SymbolView
						name={{ ios: "creditcard", android: "wallet" }}
						size={24}
						tintColor={color.accent}
					/>
				</View>
				<View style={styles.main}>
					<View style={styles.top}>
						<Text style={[text.bodyStrong, styles.title]}>
							Payout tags
							{names.length ? (
								<Text style={styles.count}>
									{"  "}
									{names.length} of {MAX_PAYOUT_TAGS}
								</Text>
							) : null}
						</Text>
						{tags.data ? (
							<Text style={styles.action}>{names.length ? "Edit" : "Add"}</Text>
						) : null}
					</View>
					{names.length ? (
						<View style={styles.chips}>
							{tags.data?.map((t) => (
								<View key={t.id} style={styles.chip}>
									{t.imageUrl ? (
										<Image
											source={avatarSource(t.imageUrl)}
											style={styles.chipImage}
											accessibilityIgnoresInvertColors
											accessible={false}
										/>
									) : null}
									<Text style={styles.chipText} numberOfLines={1}>
										{t.name}
									</Text>
								</View>
							))}
						</View>
					) : (
						<Text style={styles.body}>
							{tags.isPending
								? "Loading…"
								: tags.isError
									? "Couldn’t load your tags. Tap to try again."
									: "Where the team should send your cashout. You can add a QR code or screenshot."}
						</Text>
					)}
				</View>
			</PressableScale>
			<PayoutTagsSheet
				userId={userId}
				open={open}
				onClose={() => setOpen(false)}
			/>
		</>
	);
}

const styles = StyleSheet.create({
	card: {
		flexDirection: "row",
		gap: space[3],
		padding: space[4],
		borderRadius: radius.xl,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.bg2,
	},
	filled: { borderColor: withAlpha(color.accent, 0.45) },
	icon: {
		width: 40,
		height: 40,
		borderRadius: radius.full,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: withAlpha(color.accent, 0.12),
	},
	main: { flex: 1, minWidth: 0, gap: space[1] },
	top: { flexDirection: "row", alignItems: "center", gap: space[2] },
	title: { flex: 1 },
	action: { ...text.bodyStrong, fontSize: 14, color: color.accent },
	body: { ...text.body, fontSize: 14, lineHeight: 20, color: color.ink2 },
	count: { ...text.caption, color: color.ink2 },
	chips: { gap: space[2], marginTop: space[1] },
	chip: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[2],
		padding: 4,
		paddingRight: space[3],
		borderRadius: radius.md,
		backgroundColor: color.bg,
	},
	chipImage: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: color.surface2 },
	chipText: { ...text.bodyStrong, fontSize: 15, flexShrink: 1 },
});

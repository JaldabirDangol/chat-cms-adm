import { payoutTagsQuery } from "@lqz/chat-core/chat/queries";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius } from "@lqz/mobile-kit/theme";
import { useQuery } from "@tanstack/react-query";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { PayoutTagsSheet } from "../account/PayoutTagsSheet";

/** "Tag" in the chat header, as on the website; gold once a tag is saved. */
export function PayoutTagButton({ userId }: { userId: string }) {
	const [open, setOpen] = useState(false);
	const has = (useQuery(payoutTagsQuery(userId)).data?.length ?? 0) > 0;
	const tint = has ? color.accent : color.ink;
	return (
		<View>
			<PressableScale
				style={[styles.button, has && styles.has]}
				onPress={() => setOpen(true)}
				accessibilityRole="button"
				accessibilityLabel={has ? "Your payout tags" : "Add a payout tag"}
			>
				<SymbolView
					name={{ ios: "creditcard", android: "wallet" }}
					size={22}
					tintColor={tint}
				/>
			</PressableScale>
			<PayoutTagsSheet
				userId={userId}
				open={open}
				onClose={() => setOpen(false)}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	button: {
		minHeight: MIN_TOUCH,
		minWidth: MIN_TOUCH,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: radius.full,
		borderWidth: 1,
		borderColor: color.lineStrong,
	},
	has: { borderColor: color.accent },
});

/** Put a player in cashout: search a player, enter the amount and an optional note. */
import { createCashout, searchCustomers } from "@lqz/chat-core/api/endpoints";
import type { CustomerSummary } from "@lqz/chat-core/api/schemas";
import { parseAmountCents } from "@lqz/chat-core/chat/cashout";
import { useHaptics } from "@lqz/mobile-kit";
import { Avatar } from "@lqz/mobile-kit/chat";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { Button, useKeyboardHeight } from "@lqz/mobile-kit/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInbox } from "../inbox/InboxProvider";
import { inboxKeys } from "../inbox/inboxQueries";
import { errorText } from "../lib/errors";
import { useCashoutRefresh } from "./useCashoutRefresh";

export function AddCashoutSheet({
	open,
	onClose,
}: {
	open: boolean;
	onClose: () => void;
}) {
	const { user } = useInbox();
	const insets = useSafeAreaInsets();
	const keyboard = useKeyboardHeight();
	const haptics = useHaptics();
	const refresh = useCashoutRefresh();
	const [query, setQuery] = useState("");
	const [q, setQ] = useState("");
	const [picked, setPicked] = useState<CustomerSummary | null>(null);
	const [amount, setAmount] = useState("");
	const [note, setNote] = useState("");

	useEffect(() => {
		const t = setTimeout(() => setQ(query.trim()), 250);
		return () => clearTimeout(t);
	}, [query]);
	const found = useQuery({
		queryKey: inboxKeys.customerSearch(user.id, q),
		queryFn: ({ signal }) => searchCustomers(q, signal),
		enabled: open && q !== "" && !picked,
		staleTime: 30_000,
	});
	const cents = parseAmountCents(amount);
	const reset = () => {
		setQuery("");
		setQ("");
		setPicked(null);
		setAmount("");
		setNote("");
	};
	const add = useMutation({
		mutationFn: () =>
			createCashout({
				customerId: picked?.id ?? "",
				amountCents: cents ?? 0,
				note: note.trim() || undefined,
			}),
		onSuccess: (c) => {
			haptics.play("commit");
			refresh(c.customer.id);
			reset();
			onClose();
		},
		onError: () => haptics.play("error"),
	});
	const close = () => {
		if (add.isPending) return;
		add.reset();
		onClose();
	};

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
						Put a player in cashout
					</Text>
					{picked ? (
						<View style={styles.picked}>
							<Avatar name={picked.name} uri={picked.avatarUrl} size={32} />
							<Text style={[text.bodyStrong, styles.grow]} numberOfLines={1}>
								{picked.name}
							</Text>
							<Pressable
								onPress={() => setPicked(null)}
								accessibilityRole="button"
								style={styles.change}
							>
								<Text style={styles.changeText}>Change</Text>
							</Pressable>
						</View>
					) : (
						<>
							<TextInput
								value={query}
								onChangeText={setQuery}
								placeholder="Search player by name or email"
								placeholderTextColor={color.ink3}
								autoCapitalize="none"
								autoCorrect={false}
								accessibilityLabel="Search player"
								style={styles.input}
								keyboardAppearance="dark"
							/>
							{q !== "" && found.data ? (
								<View style={styles.results}>
									{found.data.length === 0 ? (
										<Text style={styles.none}>No players found.</Text>
									) : (
										found.data.slice(0, 5).map((c) => (
											<PressableScale
												key={c.id}
												onPress={() => setPicked(c)}
												style={styles.result}
												accessibilityRole="button"
												accessibilityLabel={`Pick ${c.name}`}
											>
												<Avatar name={c.name} uri={c.avatarUrl} size={28} />
												<Text style={[text.body, styles.grow]} numberOfLines={1}>
													{c.name}
												</Text>
											</PressableScale>
										))
									)}
								</View>
							) : null}
						</>
					)}
					<TextInput
						value={amount}
						onChangeText={setAmount}
						placeholder="Amount, e.g. 25.00"
						placeholderTextColor={color.ink3}
						keyboardType="decimal-pad"
						accessibilityLabel="Amount"
						style={styles.input}
						keyboardAppearance="dark"
					/>
					<TextInput
						value={note}
						onChangeText={setNote}
						maxLength={500}
						placeholder="Note (optional)"
						placeholderTextColor={color.ink3}
						accessibilityLabel="Note"
						style={styles.input}
						keyboardAppearance="dark"
					/>
					{amount.trim() !== "" && !cents ? (
						<Text style={styles.none}>Enter an amount like 25 or 25.50.</Text>
					) : null}
					{add.isError ? (
						<Text style={styles.error} accessibilityLiveRegion="polite">
							{errorText(add.error)}
						</Text>
					) : null}
					<Button
						label="Put in cashout"
						busy={add.isPending}
						disabled={!picked || !cents}
						onPress={() => add.mutate()}
					/>
				</View>
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(8, 5, 12, 0.6)" },
	sheet: {
		gap: space[3],
		borderTopLeftRadius: radius["2xl"],
		borderTopRightRadius: radius["2xl"],
		backgroundColor: color.bg2,
		borderWidth: 1,
		borderColor: color.lineStrong,
		paddingHorizontal: space[4],
		paddingTop: space[2],
	},
	handle: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: color.lineStrong },
	grow: { flex: 1, minWidth: 0 },
	input: {
		...text.body,
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[3],
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	picked: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[2],
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[3],
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: color.lineStrong,
	},
	change: { minHeight: MIN_TOUCH, justifyContent: "center" },
	changeText: { ...text.bodyStrong, fontSize: 14, color: color.accent },
	results: { borderRadius: radius.md, borderWidth: 1, borderColor: color.line, overflow: "hidden" },
	result: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: MIN_TOUCH, paddingHorizontal: space[3] },
	none: { ...text.caption, color: color.ink2, padding: space[2] },
	error: { ...text.caption, color: color.error },
});

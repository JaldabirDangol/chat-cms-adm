/** Customer sheet: the player's payout tags, and putting them in / clearing them from cashout. */
import { clearCashout, createCashout } from "@lqz/chat-core/api/endpoints";
import type { CustomerProfile } from "@lqz/chat-core/api/schemas";
import { formatAmount, parseAmountCents } from "@lqz/chat-core/chat/cashout";
import { useHaptics } from "@lqz/mobile-kit";
import { color, MIN_TOUCH, radius, space, text, withAlpha } from "@lqz/mobile-kit/theme";
import { Button } from "@lqz/mobile-kit/ui";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { errorText } from "../lib/errors";
import { TagList } from "./TagList";
import { useCashoutRefresh } from "./useCashoutRefresh";

export function CustomerCashoutSection({ customer }: { customer: CustomerProfile }) {
	const haptics = useHaptics();
	const refresh = useCashoutRefresh();
	const [amount, setAmount] = useState("");
	const [note, setNote] = useState("");
	const cents = parseAmountCents(amount);
	const pending = customer.cashout;
	const add = useMutation({
		mutationFn: () =>
			createCashout({
				customerId: customer.id,
				amountCents: cents ?? 0,
				note: note.trim() || undefined,
			}),
		onSuccess: () => {
			haptics.play("commit");
			refresh(customer.id);
			setAmount("");
			setNote("");
		},
		onError: () => haptics.play("error"),
	});
	const clear = useMutation({
		mutationFn: (id: string) => clearCashout(id),
		onSuccess: () => {
			haptics.play("commit");
			refresh(customer.id);
		},
		onError: () => haptics.play("error"),
	});
	const error = add.error ?? clear.error;

	return (
		<View style={styles.section}>
			<Text style={text.caption}>CASHOUT</Text>
			<Text style={styles.label}>Payout tags</Text>
			<TagList tags={customer.payoutTags} />
			{pending ? (
				<View style={styles.pending}>
					<Text style={text.body}>
						In cashout:{" "}
						<Text style={styles.amount}>{formatAmount(pending.amountCents)}</Text>
					</Text>
					{pending.note ? (
						<Text style={text.body} selectable>
							{pending.note}
						</Text>
					) : null}
					<Button
						label="Clear cashout"
						variant="secondary"
						busy={clear.isPending}
						onPress={() => clear.mutate(pending.id)}
					/>
				</View>
			) : (
				<>
					<TextInput
						value={amount}
						onChangeText={setAmount}
						keyboardType="decimal-pad"
						placeholder="Amount, e.g. 25.00"
						placeholderTextColor={color.ink3}
						accessibilityLabel="Cashout amount"
						style={styles.input}
					/>
					<TextInput
						value={note}
						onChangeText={setNote}
						maxLength={500}
						placeholder="Note (optional)"
						placeholderTextColor={color.ink3}
						accessibilityLabel="Cashout note"
						style={styles.input}
					/>
					<Button
						label="Put in cashout"
						busy={add.isPending}
						disabled={!cents}
						onPress={() => add.mutate()}
					/>
				</>
			)}
			{error ? (
				<Text style={styles.error} accessibilityLiveRegion="polite">
					{errorText(error)}
				</Text>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	section: {
		gap: space[2],
		paddingTop: space[4],
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: color.line,
	},
	label: { ...text.caption, fontSize: 12, marginTop: space[1] },
	pending: {
		gap: space[2],
		padding: space[3],
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: withAlpha(color.accent, 0.4),
		backgroundColor: withAlpha(color.accent, 0.05),
	},
	amount: { ...text.bodyStrong, color: color.accent },
	input: {
		...text.body,
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[3],
		borderRadius: radius.md,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	error: { ...text.body, color: color.error },
});

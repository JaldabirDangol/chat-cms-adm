/**
 * Inbox → Cashout (docs/api/cashout-v1.md): players the team has put in cashout, with the
 * amount and their payout tags; Clear marks one paid. Pending and Cleared, plus "Add" for a
 * player picked by search. Same rules as the web inbox's Cashout page.
 */
import { clearCashout } from "@lqz/chat-core/api/endpoints";
import type { Cashout } from "@lqz/chat-core/api/schemas";
import { formatAmount } from "@lqz/chat-core/chat/cashout";
import { useHaptics } from "@lqz/mobile-kit";
import { Avatar } from "@lqz/mobile-kit/chat";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { Button, StateView } from "@lqz/mobile-kit/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useInbox } from "../inbox/InboxProvider";
import { cashoutsQuery } from "../inbox/inboxQueries";
import { errorText } from "../lib/errors";
import { AddCashoutSheet } from "./AddCashoutSheet";
import { TagList } from "./TagList";
import { useCashoutRefresh } from "./useCashoutRefresh";

const timeFmt = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});

export function CashoutView() {
	const { user } = useInbox();
	const haptics = useHaptics();
	const [status, setStatus] = useState<"pending" | "cleared">("pending");
	const [adding, setAdding] = useState(false);
	const list = useQuery(cashoutsQuery(user.id, status));
	const rows = list.data?.cashouts ?? [];

	return (
		<View style={styles.fill}>
			<View style={styles.bar}>
				<View style={styles.segment} accessibilityRole="tablist">
					{(["pending", "cleared"] as const).map((s) => {
						const on = s === status;
						const n = s === "pending" ? (list.data?.pendingCount ?? 0) : 0;
						return (
							<PressableScale
								key={s}
								onPress={() => {
									if (on) return;
									haptics.play("select");
									setStatus(s);
								}}
								accessibilityRole="tab"
								accessibilityState={{ selected: on }}
								style={[styles.seg, on && styles.segOn]}
							>
								<Text style={[styles.segText, on && styles.segTextOn]}>
									{s === "pending" ? `Pending${n ? ` · ${n}` : ""}` : "Cleared"}
								</Text>
							</PressableScale>
						);
					})}
				</View>
				<View style={styles.grow} />
				<Button label="+ Add" onPress={() => setAdding(true)} />
			</View>
			{list.isPending ? (
				<StateView kind="loading" title="Loading cashouts" />
			) : list.isError && rows.length === 0 ? (
				<StateView
					kind="error"
					title="Couldn’t load the cashouts"
					message={errorText(list.error)}
					onRetry={() => void list.refetch()}
				/>
			) : (
				<FlatList
					data={rows}
					keyExtractor={(c) => c.id}
					renderItem={({ item }) => <Row cashout={item} />}
					contentContainerStyle={rows.length === 0 ? styles.fill : styles.content}
					refreshControl={
						<RefreshControl
							refreshing={list.isRefetching}
							onRefresh={() => void list.refetch()}
							tintColor={color.accent}
							colors={[color.accent]}
							progressBackgroundColor={color.bg2}
						/>
					}
					ListEmptyComponent={
						<StateView
							kind="empty"
							title={
								status === "pending"
									? "Nobody is in cashout"
									: "No cleared cashouts yet"
							}
							message={
								status === "pending"
									? "Tap Add, or put a player in cashout from their customer sheet."
									: null
							}
						/>
					}
				/>
			)}
			<AddCashoutSheet open={adding} onClose={() => setAdding(false)} />
		</View>
	);
}

function Row({ cashout: c }: { cashout: Cashout }) {
	const router = useRouter();
	const haptics = useHaptics();
	const refresh = useCashoutRefresh();
	const clear = useMutation({
		mutationFn: () => clearCashout(c.id),
		onSuccess: () => {
			haptics.play("commit");
			refresh(c.customer.id);
		},
		onError: () => haptics.play("error"),
	});
	const done = c.status === "cleared";
	return (
		<View style={[styles.card, done && styles.cardDone]}>
			<PressableScale
				style={styles.head}
				disabled={!c.conversationId}
				onPress={() =>
					c.conversationId &&
					router.push({ pathname: "/c/[id]", params: { id: c.conversationId } })
				}
				accessibilityRole="button"
				accessibilityLabel={`${c.customer.name}, ${formatAmount(c.amountCents)}. Open the chat`}
			>
				<Avatar name={c.customer.name} uri={c.customer.avatarUrl} size={44} />
				<View style={styles.grow}>
					<Text style={text.bodyStrong} numberOfLines={1}>
						{c.customer.name}
					</Text>
					<Text style={styles.meta} numberOfLines={1}>
						{done && c.clearedAt
							? `Cleared ${timeFmt.format(new Date(c.clearedAt))}${c.clearedBy ? ` · ${c.clearedBy.name}` : ""}`
							: `Added ${timeFmt.format(new Date(c.createdAt))}${c.createdBy ? ` · ${c.createdBy.name}` : ""}`}
					</Text>
				</View>
			</PressableScale>
			<View style={styles.amountBox}>
				<Text style={styles.label}>AMOUNT</Text>
				<Text style={[styles.amount, done && styles.amountDone]}>
					{formatAmount(c.amountCents)}
				</Text>
			</View>
			<View style={styles.block}>
				<Text style={styles.label}>
					{c.customer.payoutTags.length > 1 ? "PAYOUT TAGS" : "PAYOUT TAG"}
				</Text>
				<TagList tags={c.customer.payoutTags} />
			</View>
			{c.note ? (
				<View style={styles.block}>
					<Text style={styles.label}>NOTE</Text>
					<Text style={text.body} selectable>
						{c.note}
					</Text>
				</View>
			) : null}
			{!done ? (
				<Button
					label="Clear cashout"
					busy={clear.isPending}
					onPress={() => clear.mutate()}
				/>
			) : null}
			{clear.isError ? (
				<Text style={styles.error} accessibilityLiveRegion="polite">
					{errorText(clear.error)}
				</Text>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	fill: { flex: 1 },
	grow: { flex: 1, minWidth: 0 },
	bar: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[1],
		paddingHorizontal: space[3],
		paddingVertical: space[2],
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
	},
	segment: {
		flexDirection: "row",
		padding: 3,
		borderRadius: radius.full,
		backgroundColor: color.surface,
	},
	seg: {
		minHeight: MIN_TOUCH - 10,
		justifyContent: "center",
		paddingHorizontal: space[3],
		borderRadius: radius.full,
	},
	segOn: { backgroundColor: color.surface2 },
	segText: { ...text.body, fontSize: 14, color: color.ink2 },
	segTextOn: { color: color.ink, fontFamily: text.bodyStrong.fontFamily },
	content: { padding: space[3], gap: space[3], paddingBottom: space[10] },
	card: {
		gap: space[3],
		padding: space[4],
		borderRadius: radius.xl,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.bg2,
	},
	cardDone: { opacity: 0.8 },
	head: { flexDirection: "row", alignItems: "center", gap: space[3] },
	meta: { ...text.caption, color: color.ink2 },
	label: { ...text.caption, fontSize: 11, letterSpacing: 1, color: color.ink2 },
	amountBox: {
		gap: 2,
		paddingVertical: space[2],
		paddingHorizontal: space[3],
		borderRadius: radius.md,
		backgroundColor: color.bg,
	},
	amount: { ...text.title, fontSize: 28, lineHeight: 34, color: color.accent },
	amountDone: { color: color.ink2 },
	block: { gap: space[1] },
	error: { ...text.caption, color: color.error },
});

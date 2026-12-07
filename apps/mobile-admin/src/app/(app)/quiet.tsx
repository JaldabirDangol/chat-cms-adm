/**
 * Quiet players (docs/api/agent-v1.md), as in the web inbox: customers whose own last
 * message is older than the chosen number of days. Tap one to open the chat.
 */
import { listQuietCustomers } from "@lqz/chat-core/api/endpoints";
import {
	type QuietCustomer,
	type QuietDays,
	quietDayChoices,
} from "@lqz/chat-core/api/schemas";
import {
	DEFAULT_QUIET_DAYS,
	lastMessageLabel,
	parseQuietDays,
	quietSummary,
} from "@lqz/chat-core/chat/quiet";
import { Avatar } from "@lqz/mobile-kit/chat";
import { color, MIN_TOUCH, space, text } from "@lqz/mobile-kit/theme";
import { Button, StateView } from "@lqz/mobile-kit/ui";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
	FlatList,
	Pressable,
	RefreshControl,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { useCustomerOnline, useInbox } from "../../inbox/InboxProvider";
import { inboxKeys } from "../../inbox/inboxQueries";
import { errorText } from "../../lib/errors";
import { BackButton } from "../../ui/BackButton";
import { Chips } from "../../ui/Chips";
import { ScreenHeader } from "../../ui/ScreenHeader";

const CHOICES = quietDayChoices.map((d) => ({
	key: String(d),
	label: `${d} days`,
}));

export default function QuietScreen() {
	const { user } = useInbox();
	const router = useRouter();
	const [days, setDays] = useState<QuietDays>(DEFAULT_QUIET_DAYS);
	const list = useInfiniteQuery({
		queryKey: inboxKeys.quiet(user.id, days),
		queryFn: ({ pageParam, signal }) =>
			listQuietCustomers({ days, cursor: pageParam }, signal),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.nextCursor,
		staleTime: 60_000,
	});
	const rows = list.data?.pages.flatMap((p) => p.customers) ?? [];
	const total = list.data?.pages[0]?.total ?? rows.length;
	const now = new Date();

	return (
		<View style={styles.screen}>
			<ScreenHeader title="Quiet players" leading={<BackButton />} />
			<View style={styles.choices}>
				<Chips
					label="No message for at least"
					items={CHOICES}
					selected={String(days)}
					onSelect={(k) => setDays(parseQuietDays(k))}
				/>
			</View>
			{list.isPending ? (
				<StateView kind="loading" title="Loading the players" />
			) : list.isError && !list.data ? (
				<StateView
					kind="error"
					title="Couldn’t load the players"
					message={errorText(list.error)}
					onRetry={() => void list.refetch()}
				/>
			) : rows.length === 0 ? (
				<StateView
					kind="empty"
					message={`Everyone who has written to us did so in the last ${days} days.`}
					onRetry={() => void list.refetch()}
					retryLabel="Refresh"
				/>
			) : (
				<FlatList
					key={days}
					data={rows}
					keyExtractor={(c) => c.id}
					contentContainerStyle={styles.content}
					refreshControl={
						<RefreshControl
							refreshing={list.isRefetching && !list.isFetchingNextPage}
							onRefresh={() => void list.refetch()}
							tintColor={color.accent}
							colors={[color.accent]}
							progressBackgroundColor={color.bg2}
						/>
					}
					onEndReachedThreshold={0.5}
					onEndReached={() => {
						if (list.hasNextPage && !list.isFetching && !list.isError)
							void list.fetchNextPage();
					}}
					ListHeaderComponent={
						<View style={styles.lead}>
							<Text style={text.bodyStrong}>{quietSummary(total, days)}</Text>
							<Text style={styles.muted}>
								Only their own messages count, not our replies.
							</Text>
						</View>
					}
					ListFooterComponent={
						list.hasNextPage ? (
							<View style={styles.more}>
								<Button
									label={list.isError ? "Try again" : "Show more"}
									variant="secondary"
									busy={list.isFetchingNextPage}
									onPress={() => void list.fetchNextPage()}
								/>
							</View>
						) : undefined
					}
					renderItem={({ item }) => (
						<QuietRow
							customer={item}
							now={now}
							onOpen={() =>
								router.push({
									pathname: "/c/[id]",
									params: { id: item.conversationId },
								})
							}
						/>
					)}
				/>
			)}
		</View>
	);
}

function QuietRow({
	customer: c,
	now,
	onOpen,
}: {
	customer: QuietCustomer;
	now: Date;
	onOpen: () => void;
}) {
	const online = useCustomerOnline(c.id);
	const last = lastMessageLabel(c.lastMessageAt, now);
	return (
		<Pressable
			onPress={onOpen}
			style={({ pressed }) => [styles.row, pressed && styles.pressed]}
			accessibilityRole="button"
			accessibilityLabel={`${c.name}${online ? ", online" : ""}. ${last}`}
			accessibilityHint="Opens the conversation"
		>
			<View>
				<Avatar name={c.name} uri={c.avatarUrl} size={44} />
				{online ? <View style={styles.online} /> : null}
			</View>
			<View style={styles.grow}>
				<Text style={text.bodyStrong} numberOfLines={1}>
					{c.name}
				</Text>
				<Text style={styles.meta} numberOfLines={1}>
					{c.email}
				</Text>
				<Text style={styles.meta}>{last}</Text>
			</View>
			<Text style={styles.chevron}>›</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	choices: {
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
	},
	content: { paddingBottom: space[10] },
	lead: { padding: space[4], gap: space[1] },
	muted: { ...text.body, fontSize: 14, color: color.ink2 },
	row: {
		minHeight: MIN_TOUCH,
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		paddingHorizontal: space[4],
		paddingVertical: space[3],
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: color.line,
	},
	pressed: { backgroundColor: color.bg2 },
	online: {
		position: "absolute",
		right: 0,
		bottom: 0,
		width: 12,
		height: 12,
		borderRadius: 6,
		backgroundColor: color.success,
		borderWidth: 2,
		borderColor: color.bg,
	},
	grow: { flex: 1, minWidth: 0 },
	meta: { ...text.body, fontSize: 13, lineHeight: 18, color: color.ink2 },
	chevron: { color: color.ink2, fontSize: 24, lineHeight: 26 },
	more: { padding: space[4] },
});

/**
 * Quiet players (docs/api/agent-v1.md), as in the web inbox: customers whose own last
 * message is older than the chosen number of days. Tap one to open the chat; tick players
 * quiet for 15+ days to send them a chat message or email (docs/api/outreach-v1.md).
 */
import {
	getOutreachConfig,
	listQuietCustomers,
} from "@lqz/chat-core/api/endpoints";
import {
	type OutreachChannel,
	type QuietCustomer,
	type QuietDays,
	quietDayChoices,
} from "@lqz/chat-core/api/schemas";
import {
	type Eligibility,
	eligibility,
	ineligibleLabel,
	resultSummary,
} from "@lqz/chat-core/chat/outreach";
import {
	DEFAULT_QUIET_DAYS,
	lastMessageLabel,
	parseQuietDays,
	quietSummary,
} from "@lqz/chat-core/chat/quiet";
import { Avatar } from "@lqz/mobile-kit/chat";
import { color, MIN_TOUCH, space, text } from "@lqz/mobile-kit/theme";
import { Button, StateView } from "@lqz/mobile-kit/ui";
import {
	useInfiniteQuery,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCustomerOnline, useInbox } from "../../inbox/InboxProvider";
import { inboxKeys } from "../../inbox/inboxQueries";
import { OutreachComposer } from "../../inbox/OutreachComposer";
import { errorText } from "../../lib/errors";
import { BackButton } from "../../ui/BackButton";
import { Chips } from "../../ui/Chips";
import { ScreenHeader } from "../../ui/ScreenHeader";

const CHOICES = quietDayChoices.map((d) => ({
	key: String(d),
	label: `${d} days`,
}));
const CHANNELS = [
	{ key: "chat", label: "Chat message" },
	{ key: "email", label: "Email" },
] as const;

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
	const qc = useQueryClient();
	const insets = useSafeAreaInsets();
	const config = useQuery({
		queryKey: inboxKeys.outreachConfig(user.id),
		queryFn: ({ signal }) => getOutreachConfig(signal),
		staleTime: 5 * 60_000,
	});
	const cfg = config.data;
	const [channel, setChannel] = useState<OutreachChannel>("chat");
	const [picked, setPicked] = useState<Map<string, QuietCustomer>>(new Map());
	const [composing, setComposing] = useState(false);
	const [summary, setSummary] = useState<string | null>(null);
	const max = cfg?.maxRecipients ?? 0;
	const check = (c: QuietCustomer): Eligibility | null =>
		cfg ? eligibility(c, channel, cfg, now) : null;
	const toggle = (c: QuietCustomer) => {
		setSummary(null);
		setPicked((prev) => {
			const next = new Map(prev);
			if (next.has(c.id)) next.delete(c.id);
			else if (next.size < max) next.set(c.id, c);
			return next;
		});
	};
	const channels = cfg?.email ? CHANNELS : CHANNELS.slice(0, 1);

	return (
		<View style={styles.screen}>
			<ScreenHeader title="Quiet players" leading={<BackButton />} />
			<View style={styles.choices}>
				<Chips
					label="No message for at least"
					items={CHOICES}
					selected={String(days)}
					onSelect={(k) => {
						setDays(parseQuietDays(k));
						setPicked(new Map());
					}}
				/>
				{cfg ? (
					<Chips
						label="Reach out by"
						items={channels}
						selected={channel}
						onSelect={(k) => {
							const ch = k === "email" ? "email" : "chat";
							setChannel(ch);
							setSummary(null);
							setPicked((prev) => {
								const next = new Map<string, QuietCustomer>();
								for (const [id, c] of prev)
									if (eligibility(c, ch, cfg, new Date()).ok) next.set(id, c);
								return next;
							});
						}}
					/>
				) : null}
			</View>
			{summary ? (
				<Text style={styles.summary} accessibilityLiveRegion="polite">
					{summary}
				</Text>
			) : null}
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
							{cfg ? (
								<Text style={styles.muted}>
									Tick players quiet for {cfg.minQuietDays}+ days to message
									them; each one at most once every {cfg.cooldownDays} days per
									channel.
									{cfg.email ? "" : " Email isn’t set up on the server yet."}
								</Text>
							) : null}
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
							channel={channel}
							eligible={check(item)}
							picked={picked.has(item.id)}
							full={picked.size >= max}
							onToggle={() => toggle(item)}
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
			{cfg ? (
				<View style={[styles.bar, { paddingBottom: insets.bottom + space[3] }]}>
					<Text style={[text.bodyStrong, styles.grow]}>
						{picked.size === 0
							? "Write, then tick players"
							: `${picked.size} picked${picked.size >= max ? " (most for one send)" : ""}`}
					</Text>
					{picked.size > 0 ? (
						<Button
							label="Clear"
							variant="secondary"
							onPress={() => setPicked(new Map())}
						/>
					) : null}
					<Button
						label={channel === "email" ? "Write email" : "Write"}
						onPress={() => setComposing(true)}
					/>
				</View>
			) : null}
			<OutreachComposer
				uid={user.id}
				open={composing}
				channel={channel}
				recipients={[...picked.values()]}
				onClose={() => setComposing(false)}
				onSent={(results) => {
					setComposing(false);
					setPicked(new Map());
					setSummary(resultSummary(results, channel));
					void qc.invalidateQueries({ queryKey: inboxKeys.quietAll(user.id) });
				}}
			/>
		</View>
	);
}

function QuietRow({
	customer: c,
	now,
	channel,
	eligible,
	picked,
	full,
	onToggle,
	onOpen,
}: {
	customer: QuietCustomer;
	now: Date;
	channel: OutreachChannel;
	eligible: Eligibility | null;
	picked: boolean;
	full: boolean;
	onToggle: () => void;
	onOpen: () => void;
}) {
	const online = useCustomerOnline(c.id);
	const last = lastMessageLabel(c.lastMessageAt, now);
	const blocked = eligible && !eligible.ok ? eligible : null;
	const canPick = eligible !== null && blocked === null && (picked || !full);
	return (
		<View style={styles.rowWrap}>
			{eligible ? (
				<Pressable
					onPress={onToggle}
					disabled={!canPick}
					style={styles.check}
					accessibilityRole="checkbox"
					accessibilityState={{ checked: picked, disabled: !canPick }}
					accessibilityLabel={`Pick ${c.name}`}
					hitSlop={4}
				>
					<View
						style={[
							styles.box,
							picked && styles.boxOn,
							!canPick && styles.boxOff,
						]}
					>
						{picked ? <Text style={styles.tick}>✓</Text> : null}
					</View>
				</Pressable>
			) : null}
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
					{blocked ? (
						<Text style={styles.meta}>
							{ineligibleLabel(blocked, c, channel, now)}
						</Text>
					) : null}
				</View>
				<Text style={styles.chevron}>›</Text>
			</Pressable>
		</View>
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
	rowWrap: {
		flexDirection: "row",
		alignItems: "center",
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: color.line,
	},
	check: {
		width: MIN_TOUCH,
		minHeight: MIN_TOUCH,
		alignItems: "center",
		justifyContent: "center",
		marginLeft: space[2],
	},
	box: {
		width: 24,
		height: 24,
		borderRadius: 6,
		borderWidth: 2,
		borderColor: color.ink2,
		alignItems: "center",
		justifyContent: "center",
	},
	boxOn: { backgroundColor: color.accent, borderColor: color.accent },
	boxOff: { opacity: 0.3 },
	tick: { color: color.bg, fontSize: 15, fontWeight: "800", lineHeight: 18 },
	bar: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[2],
		paddingHorizontal: space[4],
		paddingTop: space[3],
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: color.lineStrong,
		backgroundColor: color.bg2,
	},
	summary: {
		...text.body,
		fontSize: 14,
		margin: space[4],
		marginBottom: 0,
		padding: space[3],
		borderRadius: 12,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: color.lineStrong,
		backgroundColor: color.bg2,
	},
	row: {
		flex: 1,
		minHeight: MIN_TOUCH,
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		paddingHorizontal: space[4],
		paddingVertical: space[3],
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

/**
 * Inbox (plan §7b): views All · Unread · Unassigned · Mine with counts, search, live
 * updates over the socket (InboxProvider), pull to refresh, endless scrolling, swipe
 * actions (assign to me, mark read). Same list rules as the web inbox (chat-core inbox.ts
 * + inboxCache.ts). A new message moves its row to the top with a layout animation; if
 * the agent has scrolled down, a "New" pill appears instead of moving the list.
 */
import {
	assignConversation,
	markAgentRead,
} from "@lqz/chat-core/api/endpoints";
import {
	type Conversation,
	type InboxView,
	inboxViews,
} from "@lqz/chat-core/api/schemas";
import { flattenPages } from "@lqz/chat-core/chat/inbox";
import { useHaptics } from "@lqz/mobile-kit";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { ConnectionBanner, StateView } from "@lqz/mobile-kit/ui";
import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	type NativeScrollEvent,
	type NativeSyntheticEvent,
	RefreshControl,
	ScrollView,
	StyleSheet,
	Text,
	TextInput,
	View,
} from "react-native";
import Animated, {
	FadeIn,
	FadeOut,
	LinearTransition,
} from "react-native-reanimated";
import { CashoutView } from "../../../cashout/CashoutView";
import { useInbox } from "../../../inbox/InboxProvider";
import { InboxRow } from "../../../inbox/InboxRow";
import {
	applyConversation,
	getOpenConversation,
	patchConversation,
	visibleInView,
} from "../../../inbox/inboxCache";
import {
	cashoutsQuery,
	countsQuery,
	inboxKeys,
	listQuery,
	onlineCustomersQuery,
} from "../../../inbox/inboxQueries";
import { errorText } from "../../../lib/errors";
import {
	countLabel,
	emptyText,
	markedRead,
	markReadTarget,
	rowView,
	type SwipeKind,
	VIEW_LABELS,
} from "../../../lib/inboxRow";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { VaultPinDialog } from "../../../vault/VaultPinDialog";

export default function InboxScreen() {
	const { user, realtime, typing, fresh } = useInbox();
	const uid = user.id;
	const qc = useQueryClient();
	const router = useRouter();
	const haptics = useHaptics();
	const [view, setView] = useState<InboxView>("all");
	// Cashout sits beside the views (docs/api/cashout-v1.md) and replaces the list.
	const [cashoutTab, setCashoutTab] = useState(false);
	const pendingCashouts =
		useQuery(cashoutsQuery(uid, "pending")).data?.pendingCount ?? 0;
	const [search, setSearch] = useState("");
	const [q, setQ] = useState("");
	const [actionError, setActionError] = useState<string | null>(null);
	const [refreshing, setRefreshing] = useState(false);
	// Hidden vault: hold the title for 3 seconds (docs/api/vault-v1.md).
	const [vaultPin, setVaultPin] = useState(false);
	useEffect(() => {
		const t = setTimeout(() => setQ(search.trim()), 300);
		return () => clearTimeout(t);
	}, [search]);

	const list = useInfiniteQuery(listQuery(uid, view, q));
	const counts = useQuery(countsQuery(uid));
	const online = useQuery(onlineCustomersQuery(uid));
	const onlineIds = useMemo(() => new Set(online.data ?? []), [online.data]);
	const conversations = useMemo(
		() =>
			flattenPages(list.data).filter((c) =>
				visibleInView(c, view, getOpenConversation()),
			),
		[list.data, view],
	);

	// "New" pill: the top row changed while the agent is scrolled down.
	const listRef = useRef<Animated.FlatList<Conversation>>(null);
	const scrolledDown = useRef(false);
	const topId = conversations[0]?.id;
	const lastTop = useRef(topId);
	const [newPill, setNewPill] = useState(false);
	useEffect(() => {
		if (topId !== lastTop.current && lastTop.current !== undefined) {
			if (scrolledDown.current) setNewPill(true);
		}
		lastTop.current = topId;
	}, [topId]);
	const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
		const down = e.nativeEvent.contentOffset.y > 160;
		scrolledDown.current = down;
		if (!down) setNewPill(false);
	}, []);

	const assign = useMutation({
		mutationFn: (c: Conversation) => assignConversation(c.id, uid),
		onSuccess: (c) => {
			setActionError(null);
			applyConversation(qc, uid, c);
			void qc.invalidateQueries({ queryKey: inboxKeys.counts(uid) });
		},
		onError: (e) => {
			haptics.play("error");
			setActionError(errorText(e));
		},
	});
	const markRead = useMutation({
		mutationFn: async (c: Conversation) => {
			const id = markReadTarget(c);
			if (id) await markAgentRead(c.id, id);
			return c;
		},
		onMutate: (c) => patchConversation(qc, uid, c.id, markedRead),
		onSuccess: () => {
			setActionError(null);
			void qc.invalidateQueries({ queryKey: inboxKeys.counts(uid) });
		},
		onError: (e, c) => {
			haptics.play("error");
			setActionError(errorText(e));
			void qc.invalidateQueries({
				queryKey: inboxKeys.conversation(uid, c.id),
			});
			void qc.invalidateQueries({ queryKey: inboxKeys.lists(uid) });
		},
	});
	const { mutate: assignMutate } = assign;
	const { mutate: readMutate } = markRead;
	const onAction = useCallback(
		(kind: SwipeKind, c: Conversation) =>
			kind === "assign" ? assignMutate(c) : readMutate(c),
		[assignMutate, readMutate],
	);
	const onOpen = useCallback(
		(c: Conversation) =>
			router.push({ pathname: "/c/[id]", params: { id: c.id } }),
		[router],
	);
	const onGlowShown = useCallback((id: string) => fresh.delete(id), [fresh]);

	const refresh = async () => {
		setRefreshing(true);
		haptics.play("threshold");
		try {
			await Promise.all([list.refetch(), counts.refetch(), online.refetch()]);
		} finally {
			setRefreshing(false);
		}
	};

	const now = new Date();

	return (
		<View style={styles.screen}>
			<ScreenHeader
				title="Inbox"
				onTitleHold={() => {
					haptics.play("threshold");
					setVaultPin(true);
				}}
				subtitle={
					realtime.state === "online"
						? "Live"
						: realtime.state === "connecting"
							? "Connecting…"
							: "Offline"
				}
			/>
			<ConnectionBanner offline={realtime.state === "offline"} />
			<View style={styles.tools}>
				{cashoutTab ? null : (
				<TextInput
					value={search}
					onChangeText={setSearch}
					placeholder="Search name or email"
					placeholderTextColor={color.ink3}
					autoCapitalize="none"
					autoCorrect={false}
					returnKeyType="search"
					clearButtonMode="while-editing"
					accessibilityLabel="Search conversations"
					style={styles.search}
				/>
				)}
				<ScrollView
					horizontal
					showsHorizontalScrollIndicator={false}
					keyboardShouldPersistTaps="handled"
					contentContainerStyle={styles.views}
					accessibilityRole="tablist"
				>
					{inboxViews.map((v) => {
						const active = !cashoutTab && v === view;
						const n = countLabel(counts.data, v);
						return (
							<PressableScale
								key={v}
								onPress={() => {
									if (active) return;
									haptics.play("select");
									setCashoutTab(false);
									setView(v);
								}}
								accessibilityRole="tab"
								accessibilityState={{ selected: active }}
								accessibilityLabel={`${VIEW_LABELS[v]}${n ? `, ${n}` : ""}`}
								style={[styles.viewChip, active && styles.viewActive]}
							>
								<Text
									style={[styles.viewText, active && styles.viewTextActive]}
									numberOfLines={1}
								>
									{VIEW_LABELS[v]}
								</Text>
								{n ? (
									<Text
										style={[styles.viewCount, active && styles.viewTextActive]}
									>
										{n}
									</Text>
								) : null}
							</PressableScale>
						);
					})}
					<PressableScale
						onPress={() => {
							if (cashoutTab) return;
							haptics.play("select");
							setCashoutTab(true);
						}}
						accessibilityRole="tab"
						accessibilityState={{ selected: cashoutTab }}
						accessibilityLabel={`Cashout${pendingCashouts ? `, ${pendingCashouts}` : ""}`}
						style={[styles.viewChip, cashoutTab && styles.viewActive]}
					>
						<Text
							style={[styles.viewText, cashoutTab && styles.viewTextActive]}
							numberOfLines={1}
						>
							Cashout
						</Text>
						{pendingCashouts ? (
							<Text
								style={[styles.viewCount, cashoutTab && styles.viewTextActive]}
							>
								{pendingCashouts}
							</Text>
						) : null}
					</PressableScale>
				</ScrollView>
			</View>
			{actionError ? (
				<PressableScale
					onPress={() => setActionError(null)}
					style={styles.actionError}
					accessibilityRole="button"
					accessibilityHint="Dismiss"
				>
					<Text style={styles.actionErrorText} accessibilityLiveRegion="polite">
						{actionError}
					</Text>
				</PressableScale>
			) : null}

			{cashoutTab ? (
				<CashoutView />
			) : list.isPending ? (
				<StateView kind="loading" title="Loading conversations" />
			) : list.isError && conversations.length === 0 ? (
				<StateView
					kind="error"
					title="Couldn’t load the inbox"
					message={errorText(list.error)}
					onRetry={() => void list.refetch()}
				/>
			) : (
				<View style={styles.fill}>
					<Animated.FlatList
						ref={listRef}
						data={conversations}
						keyExtractor={(c) => c.id}
						itemLayoutAnimation={LinearTransition.duration(160)}
						renderItem={({ item }) => (
							<InboxRow
								conversation={item}
								view={rowView(item, uid, now, {
									online: onlineIds.has(item.customer.id),
									typing: typing
										.inConversation(item.id, uid)
										.some((t) => t.role === "customer"),
								})}
								myId={uid}
								online={onlineIds.has(item.customer.id)}
								glow={fresh.has(item.id)}
								onGlowShown={onGlowShown}
								onOpen={onOpen}
								onAction={onAction}
							/>
						)}
						onScroll={onScroll}
						scrollEventThrottle={64}
						onEndReachedThreshold={0.5}
						onEndReached={() => {
							if (list.hasNextPage && !list.isFetchingNextPage) {
								void list.fetchNextPage();
							}
						}}
						refreshControl={
							<RefreshControl
								refreshing={refreshing}
								onRefresh={() => void refresh()}
								tintColor={color.accent}
								colors={[color.accent]}
								progressBackgroundColor={color.bg2}
							/>
						}
						ListEmptyComponent={
							<StateView kind="empty" title={emptyText(view, q)} />
						}
						ListFooterComponent={
							list.isFetchingNextPage ? (
								<Text style={styles.footer}>Loading more…</Text>
							) : list.isFetchNextPageError ? (
								<PressableScale
									onPress={() => void list.fetchNextPage()}
									accessibilityRole="button"
									style={styles.footerButton}
								>
									<Text style={styles.footer}>
										Couldn’t load more. Tap to retry.
									</Text>
								</PressableScale>
							) : undefined
						}
						keyboardShouldPersistTaps="handled"
						contentContainerStyle={conversations.length === 0 && styles.fill}
					/>
					{newPill ? (
						<Animated.View
							entering={FadeIn.duration(160)}
							exiting={FadeOut.duration(120)}
							style={styles.pillWrap}
							pointerEvents="box-none"
						>
							<PressableScale
								onPress={() => {
									haptics.play("select");
									setNewPill(false);
									listRef.current?.scrollToOffset({
										offset: 0,
										animated: true,
									});
								}}
								style={styles.pill}
								accessibilityRole="button"
								accessibilityLabel="New messages. Scroll to the top"
							>
								<Text style={styles.pillText}>↑ New</Text>
							</PressableScale>
						</Animated.View>
					) : null}
				</View>
			)}
			<VaultPinDialog
				open={vaultPin}
				mode="open"
				onUnlocked={() => {
					setVaultPin(false);
					router.push("/vault");
				}}
				onClose={() => setVaultPin(false)}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	fill: { flex: 1 },
	tools: {
		gap: space[2],
		paddingHorizontal: space[3],
		paddingTop: space[3],
		paddingBottom: space[2],
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
	},
	search: {
		...text.body,
		minHeight: MIN_TOUCH,
		paddingHorizontal: space[3],
		borderRadius: radius.full,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	// Fills the width; scrolls on narrow phones and with large text instead of cutting labels.
	views: { flexGrow: 1, gap: space[1] },
	viewChip: {
		flexGrow: 1,
		minHeight: MIN_TOUCH - 6,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 4,
		paddingHorizontal: space[2],
		borderRadius: radius.full,
	},
	viewActive: { backgroundColor: color.accent },
	viewText: { ...text.body, fontSize: 13, color: color.ink2 },
	viewCount: { ...text.caption, fontSize: 11, color: color.ink2 },
	viewTextActive: { color: color.bg, fontFamily: text.bodyStrong.fontFamily },
	actionError: {
		paddingHorizontal: space[4],
		paddingVertical: space[2],
		backgroundColor: "rgba(255, 107, 125, 0.12)",
	},
	actionErrorText: { ...text.body, fontSize: 14 },
	footer: { ...text.caption, textAlign: "center", padding: space[4] },
	footerButton: { minHeight: MIN_TOUCH },
	pillWrap: {
		position: "absolute",
		top: space[3],
		left: 0,
		right: 0,
		alignItems: "center",
	},
	pill: {
		paddingHorizontal: space[4],
		minHeight: 36,
		justifyContent: "center",
		borderRadius: radius.full,
		backgroundColor: color.accent,
	},
	pillText: { ...text.bodyStrong, fontSize: 14, color: color.bg },
});

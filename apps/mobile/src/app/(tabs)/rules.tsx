/**
 * Rules & Games (plan §7) from the website's CMS JSON (docs/api/cms-v1.md): rules as a list
 * of cards, one open at a time (a second row of chips under the tabs looked like two
 * categories; owner, 2026-12-07), games as a grid of circles with the website's gold ring,
 * and the team's live wins while they are switched on. Every text is the team's; when the CMS
 * can't be reached the screen says so and offers a retry.
 */
import { useHaptics } from "@lqz/mobile-kit";
import { useEntrance } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { StateView } from "@lqz/mobile-kit/ui";
import { useIsFocused } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import {
	FlatList,
	Pressable,
	RefreshControl,
	ScrollView,
	StyleSheet,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import Animated from "react-native-reanimated";
import { GameCircle, useRingClock } from "../../content/GameCircle";
import { LiveWinsList, useLiveWins } from "../../content/LiveWins";
import { useGames, useRules, useSite } from "../../content/useContent";
import {
	ContentUnavailableError,
	type Rule,
	ruleParagraphs,
} from "../../lib/cms";
import { Chips } from "../../ui/Chips";
import { ScreenHeader } from "../../ui/ScreenHeader";

type Tab = "rules" | "games" | "wins";

function unavailableMessage(error: unknown): string {
	return error instanceof ContentUnavailableError && error.reason === "network"
		? "Couldn’t reach the website. Check your connection."
		: "This content isn’t available right now.";
}

export default function RulesScreen() {
	const site = useSite();
	const [tab, setTab] = useState<Tab>("rules");
	const labels = site.site?.rules;
	const live = useLiveWins(useIsFocused());
	// Switched off, or no wins: the choice is not there (as the website's strip).
	const hasWins = live.wins.length > 0;
	const shown = tab === "wins" && !hasWins ? "rules" : tab;
	return (
		<View style={styles.screen}>
			<ScreenHeader
				title={labels?.heading ?? "Rules"}
				subtitle={labels?.lead}
			/>
			<View style={styles.tabs}>
				<Chips
					label="Rules, games or live wins"
					items={[
						{ key: "rules", label: labels?.rulesTab ?? "Rules" },
						{ key: "games", label: labels?.gamesTab ?? "Games" },
						...(hasWins ? [{ key: "wins", label: "Live wins" }] : []),
					]}
					selected={shown}
					onSelect={(k) => setTab(k as Tab)}
				/>
			</View>
			{shown === "wins" ? (
				<LiveWinsList
					wins={live.wins}
					updatedAt={live.updatedAt}
					onRefresh={live.refetch}
				/>
			) : shown === "rules" ? (
				<RulesView empty={labels?.empty ?? null} />
			) : (
				<GamesView empty={labels?.gamesEmpty ?? null} />
			)}
		</View>
	);
}

function RulesView({ empty }: { empty: string | null }) {
	const rules = useRules();
	const list = rules.data?.rules ?? [];
	// The first rule is open until the reader chooses; null = all closed.
	const [chosen, setOpenId] = useState<number | null | undefined>(undefined);
	const openId = chosen === undefined ? (list[0]?.id ?? null) : chosen;
	const [refreshing, setRefreshing] = useState(false);

	if (rules.isPending)
		return <StateView kind="loading" title="Loading the rules" />;
	if (rules.isError && !rules.data) {
		return (
			<StateView
				kind="error"
				title="Couldn’t load the rules"
				message={unavailableMessage(rules.error)}
				onRetry={() => void rules.refetch()}
			/>
		);
	}
	if (list.length === 0) {
		return (
			<StateView
				kind="empty"
				message={empty}
				onRetry={() => void rules.refetch()}
				retryLabel="Refresh"
			/>
		);
	}
	return (
		<ScrollView
			contentContainerStyle={styles.rulesContent}
			refreshControl={
				<RefreshControl
					refreshing={refreshing}
					tintColor={color.accent}
					colors={[color.accent]}
					progressBackgroundColor={color.surface}
					onRefresh={async () => {
						setRefreshing(true);
						await rules.refetch();
						setRefreshing(false);
					}}
				/>
			}
		>
			{list.map((r) => (
				<RuleCard
					key={r.id}
					rule={r}
					open={r.id === openId}
					onToggle={() => setOpenId(r.id === openId ? null : r.id)}
				/>
			))}
		</ScrollView>
	);
}

/** One rule: its title is always visible, tapping it opens or closes the text below. */
function RuleCard({
	rule,
	open,
	onToggle,
}: {
	rule: Rule;
	open: boolean;
	onToggle: () => void;
}) {
	const haptics = useHaptics();
	return (
		<View style={[styles.card, open && styles.cardOpen]}>
			<Pressable
				style={({ pressed }) => [styles.cardHead, pressed && styles.pressed]}
				onPress={() => {
					haptics.play("select");
					onToggle();
				}}
				accessibilityRole="button"
				accessibilityLabel={rule.title}
				accessibilityState={{ expanded: open }}
			>
				<Text style={[styles.cardTitle, open && styles.cardTitleOpen]}>
					{rule.title}
				</Text>
				<SymbolView
					name={
						open
							? { ios: "chevron.up", android: "keyboard_arrow_up" }
							: { ios: "chevron.down", android: "keyboard_arrow_down" }
					}
					size={24}
					tintColor={open ? color.accent : color.ink2}
				/>
			</Pressable>
			{open ? <RuleText rule={rule} /> : null}
		</View>
	);
}

function RuleText({ rule }: { rule: Rule }) {
	const enter = useEntrance("nudge", true);
	return (
		<Animated.View style={[styles.cardBody, enter]}>
			{ruleParagraphs(rule).map((p, i) => (
				// Paragraph order is the content; the index is a stable key here.
				// biome-ignore lint/suspicious/noArrayIndexKey: static list
				<Text key={i} style={styles.paragraph}>
					{p}
				</Text>
			))}
		</Animated.View>
	);
}

function GamesView({ empty }: { empty: string | null }) {
	const games = useGames();
	const clock = useRingClock(useIsFocused());
	const { width } = useWindowDimensions();
	const columns = width >= 700 ? 4 : 3;
	const cell = Math.floor(
		(width - space[4] * 2 - space[3] * (columns - 1)) / columns,
	);
	const [refreshing, setRefreshing] = useState(false);

	if (games.isPending)
		return <StateView kind="loading" title="Loading the games" />;
	if (games.isError && !games.data) {
		return (
			<StateView
				kind="error"
				title="Couldn’t load the games"
				message={unavailableMessage(games.error)}
				onRetry={() => void games.refetch()}
			/>
		);
	}
	const list = games.data?.games ?? [];
	if (list.length === 0) {
		return (
			<StateView
				kind="empty"
				message={empty}
				onRetry={() => void games.refetch()}
				retryLabel="Refresh"
			/>
		);
	}
	return (
		<FlatList
			data={list}
			key={columns}
			numColumns={columns}
			keyExtractor={(g) => String(g.id)}
			columnWrapperStyle={{ gap: space[3] }}
			contentContainerStyle={styles.games}
			refreshControl={
				<RefreshControl
					refreshing={refreshing}
					tintColor={color.accent}
					colors={[color.accent]}
					progressBackgroundColor={color.surface}
					onRefresh={async () => {
						setRefreshing(true);
						await games.refetch();
						setRefreshing(false);
					}}
				/>
			}
			renderItem={({ item, index }) => (
				<GameCircle game={item} index={index} size={cell} clock={clock} />
			)}
		/>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	rulesContent: { padding: space[4], gap: space[3], paddingBottom: space[8] },
	card: {
		borderRadius: radius.xl,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.bg2,
		overflow: "hidden",
	},
	cardOpen: { borderColor: color.lineStrong, backgroundColor: color.surface },
	cardHead: {
		minHeight: MIN_TOUCH + 12,
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		paddingHorizontal: space[4],
		paddingVertical: space[3],
	},
	pressed: { opacity: 0.7 },
	cardTitle: { ...text.title, flex: 1, fontSize: 17, lineHeight: 24 },
	cardTitleOpen: { color: color.accent },
	cardBody: {
		gap: space[3],
		paddingHorizontal: space[4],
		paddingBottom: space[5],
	},
	paragraph: { ...text.body, color: color.ink },
	games: { padding: space[4], gap: space[5] },
	tabs: {
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
	},
});

/**
 * Live wins as a list (docs/api/live-wins-v1.md): the wins the team posts, newest first,
 * each with its game's picture. The website scrolls the same wins in a strip; on a phone a
 * list is easier to read. Shown only while the team has live wins switched on.
 */
import { getPublicLiveWins } from "@lqz/chat-core/api/endpoints";
import type { LiveWin } from "@lqz/chat-core/api/schemas";
import { useEntrance } from "@lqz/mobile-kit/motion";
import { color, radius, space, text, withAlpha } from "@lqz/mobile-kit/theme";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import type { Game } from "../lib/cms";
import { gameOfWin, wonLabel } from "../lib/liveWins";
import { useGames } from "./useContent";

/** Refreshed every minute while `active`, like the website. */
export function useLiveWins(active: boolean) {
	const q = useQuery({
		queryKey: ["live-wins"],
		queryFn: ({ signal }) => getPublicLiveWins(signal),
		staleTime: 30_000,
		refetchInterval: active ? 60_000 : false,
	});
	return {
		wins: q.data?.enabled ? q.data.wins : [],
		updatedAt: q.dataUpdatedAt,
		refetch: q.refetch,
	};
}

export function LiveWinsList({
	wins,
	updatedAt,
	onRefresh,
}: {
	wins: readonly LiveWin[];
	updatedAt: number;
	onRefresh: () => Promise<unknown>;
}) {
	const games = useGames().data?.games ?? [];
	const [refreshing, setRefreshing] = useState(false);
	const now = new Date(updatedAt);
	return (
		<FlatList
			data={wins}
			extraData={updatedAt}
			keyExtractor={(w) => w.id}
			contentContainerStyle={styles.list}
			refreshControl={
				<RefreshControl
					refreshing={refreshing}
					tintColor={color.accent}
					colors={[color.accent]}
					progressBackgroundColor={color.surface}
					onRefresh={async () => {
						setRefreshing(true);
						await onRefresh();
						setRefreshing(false);
					}}
				/>
			}
			renderItem={({ item, index }) => (
				<WinRow
					win={item}
					game={gameOfWin(item.game, games)}
					when={wonLabel(item.createdAt, now)}
					newest={index === 0}
				/>
			)}
		/>
	);
}

function WinRow({
	win: w,
	game,
	when,
	newest,
}: {
	win: LiveWin;
	game: Game | undefined;
	when: string;
	newest: boolean;
}) {
	const enter = useEntrance("nudge", true);
	return (
		<Animated.View
			style={[styles.row, newest && styles.newest, enter]}
			accessible
			accessibilityLabel={`${w.player} won ${w.amount} on ${w.game}, ${when}`}
		>
			<View style={styles.ring}>
				{game ? (
					<Image
						source={{ uri: game.image.url }}
						style={styles.picture}
						contentFit="cover"
						transition={200}
					/>
				) : (
					<View style={[styles.picture, styles.noPicture]}>
						<Text style={styles.initial}>
							{[...w.game][0]?.toUpperCase() ?? ""}
						</Text>
					</View>
				)}
			</View>
			<View style={styles.main}>
				<Text style={text.bodyStrong} numberOfLines={1}>
					{w.player}
				</Text>
				<Text style={styles.game} numberOfLines={1}>
					{w.game}
				</Text>
			</View>
			<View style={styles.side}>
				<Text style={styles.amount} numberOfLines={2}>
					{w.amount}
				</Text>
				<Text style={text.caption}>{when}</Text>
			</View>
		</Animated.View>
	);
}

const PICTURE = 46;

const styles = StyleSheet.create({
	list: { padding: space[4], gap: space[3], paddingBottom: space[8] },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		padding: space[3],
		borderRadius: radius.xl,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.bg2,
	},
	newest: {
		borderColor: withAlpha(color.accent, 0.6),
		backgroundColor: color.surface,
		boxShadow: `0 0 16px 0 ${withAlpha(color.accent, 0.22)}`,
	},
	ring: {
		padding: 3,
		borderRadius: radius.full,
		borderWidth: 1.5,
		borderStyle: "dashed",
		borderColor: color.accent,
	},
	picture: { width: PICTURE, height: PICTURE, borderRadius: PICTURE / 2 },
	noPicture: {
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: color.surface2,
	},
	initial: { ...text.title, fontSize: 20, color: color.accent },
	main: { flex: 1, minWidth: 0 },
	game: { ...text.body, fontSize: 14, color: color.accent2 },
	side: { alignItems: "flex-end", maxWidth: "45%" },
	amount: {
		...text.title,
		fontSize: 18,
		lineHeight: 24,
		color: color.accent,
		textAlign: "right",
	},
});

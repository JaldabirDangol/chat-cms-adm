/**
 * Live wins (plan §7b, docs/api/live-wins-v1.md): the banner on/off, adding a win with the
 * same suggestions as the web inbox (customers, the website's games, games used before),
 * and deleting one.
 */
import {
	createLiveWin,
	deleteLiveWin,
	getSettings,
	listLiveWins,
	searchCustomers,
	setLiveWinsBanner,
} from "@lqz/chat-core/api/endpoints";
import {
	type AgentLiveWin,
	type CustomerSummary,
	LIVE_WIN_LIMITS,
	type LiveWinInput,
	type Settings,
} from "@lqz/chat-core/api/schemas";
import { useHaptics } from "@lqz/mobile-kit";
import { Avatar } from "@lqz/mobile-kit/chat";
import { PressableScale } from "@lqz/mobile-kit/motion";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { Button, ConfirmDialog } from "@lqz/mobile-kit/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
	KeyboardAvoidingView,
	ScrollView,
	StyleSheet,
	Switch,
	Text,
	View,
} from "react-native";
import { SITE_URL } from "../../config";
import { useInbox } from "../../inbox/InboxProvider";
import { inboxKeys } from "../../inbox/inboxQueries";
import { errorText } from "../../lib/errors";
import { fetchGameNames, matchSuggestions } from "../../lib/games";
import { mergeSuggestions } from "../../lib/liveWins";
import { BackButton } from "../../ui/BackButton";
import { Field } from "../../ui/Field";
import { ScreenHeader } from "../../ui/ScreenHeader";

const EMPTY: LiveWinInput = { player: "", game: "", amount: "" };

export default function LiveWinsScreen() {
	const { user } = useInbox();
	const wins = useQuery({
		queryKey: inboxKeys.liveWins(user.id),
		queryFn: ({ signal }) => listLiveWins(signal),
	});
	return (
		<KeyboardAvoidingView style={styles.screen} behavior="padding">
			<ScreenHeader title="Live wins" leading={<BackButton />} />
			<ScrollView
				contentContainerStyle={styles.content}
				keyboardShouldPersistTaps="handled"
			>
				<Banner />
				<AddWin past={wins.data ?? []} />
				<View style={styles.section}>
					<Text style={[text.title, styles.title]} accessibilityRole="header">
						Wins
					</Text>
					{wins.data ? (
						<WinList wins={wins.data} />
					) : wins.isError ? (
						<>
							<Text style={styles.muted}>{errorText(wins.error)}</Text>
							<Button
								label="Try again"
								variant="secondary"
								busy={wins.isFetching}
								onPress={() => void wins.refetch()}
							/>
						</>
					) : (
						<Text style={styles.muted}>Loading…</Text>
					)}
				</View>
			</ScrollView>
		</KeyboardAvoidingView>
	);
}

function Banner() {
	const { user } = useInbox();
	const qc = useQueryClient();
	const haptics = useHaptics();
	const key = inboxKeys.settings(user.id);
	const settings = useQuery({
		queryKey: key,
		queryFn: ({ signal }) => getSettings(signal),
	});
	const save = useMutation({
		mutationFn: setLiveWinsBanner,
		onSuccess: (next) => qc.setQueryData<Settings>(key, next),
		onError: () => haptics.play("error"),
	});
	const on = save.isPending
		? save.variables
		: (settings.data?.liveWinsBanner ?? false);
	const error = save.error ?? settings.error;
	return (
		<View style={styles.section}>
			<View style={styles.banner}>
				<View style={styles.grow}>
					<Text style={text.bodyStrong}>Show live wins</Text>
					<Text style={styles.muted}>
						The newest 20 wins show on the website and in the customer app while
						this is on.
					</Text>
				</View>
				<Switch
					value={on}
					disabled={!settings.data || save.isPending}
					onValueChange={(v) => {
						haptics.play("select");
						save.mutate(v);
					}}
					trackColor={{ false: color.surface2, true: color.accent }}
					thumbColor={color.ink}
					accessibilityLabel="Show live wins"
				/>
			</View>
			{error ? (
				<Text style={styles.error} accessibilityLiveRegion="polite">
					{errorText(error)}
				</Text>
			) : null}
		</View>
	);
}

function AddWin({ past }: { past: readonly AgentLiveWin[] }) {
	const { user } = useInbox();
	const qc = useQueryClient();
	const haptics = useHaptics();
	const [form, setForm] = useState<LiveWinInput>(EMPTY);
	// The customer picked for Player; typing a name afterwards unlinks them.
	const [player, setPlayer] = useState<CustomerSummary | null>(null);
	const [focus, setFocus] = useState<"player" | "game" | null>(null);
	const [q, setQ] = useState("");
	useEffect(() => {
		const t = setTimeout(() => setQ(form.player.trim()), 250);
		return () => clearTimeout(t);
	}, [form.player]);
	const players = useQuery({
		queryKey: inboxKeys.customerSearch(user.id, q),
		queryFn: ({ signal }) => searchCustomers(q, signal),
		enabled: q !== "",
		staleTime: 30_000,
	});
	const cmsGames = useQuery({
		queryKey: inboxKeys.gameNames(user.id),
		queryFn: ({ signal }) => fetchGameNames(SITE_URL, signal),
		staleTime: 5 * 60_000,
	});
	const games = matchSuggestions(
		mergeSuggestions(
			cmsGames.data ?? [],
			past.map((w) => w.game),
		),
		form.game,
	);
	const add = useMutation({
		mutationFn: createLiveWin,
		onSuccess: (win) => {
			haptics.play("success");
			qc.setQueryData<AgentLiveWin[]>(inboxKeys.liveWins(user.id), (old) => [
				win,
				...(old ?? []),
			]);
			setForm(EMPTY);
			setPlayer(null);
			setFocus(null);
		},
		onError: () => haptics.play("error"),
	});
	const ready = Boolean(
		form.player.trim() && form.game.trim() && form.amount.trim(),
	);
	const set = (key: keyof LiveWinInput) => (value: string) =>
		setForm((f) => ({ ...f, [key]: value }));

	return (
		<View style={styles.section}>
			<Text style={[text.title, styles.title]} accessibilityRole="header">
				Add a win
			</Text>
			<Field
				label="Player"
				value={form.player}
				onChangeText={(value) => {
					setPlayer(null);
					set("player")(value);
				}}
				onFocus={() => setFocus("player")}
				maxLength={LIVE_WIN_LIMITS.player}
				placeholder="Search or type a name"
				autoCorrect={false}
			/>
			{player ? (
				<View style={styles.picked}>
					<Avatar name={player.name} uri={player.avatarUrl} size={28} />
					<Text style={[styles.muted, styles.grow]}>
						Their picture shows in the customer app.
					</Text>
				</View>
			) : focus === "player" && q ? (
				<>
					<PlayerSuggestions
						customers={players.data?.slice(0, 6) ?? []}
						onPick={(c) => {
							setPlayer(c);
							set("player")(
								[...c.name].slice(0, LIVE_WIN_LIMITS.player).join(""),
							);
						}}
					/>
					<Text style={styles.muted}>
						Pick a customer to show their picture. A name you type yourself
						shows a letter.
					</Text>
				</>
			) : null}
			<Field
				label="Game"
				value={form.game}
				onChangeText={set("game")}
				onFocus={() => setFocus("game")}
				maxLength={LIVE_WIN_LIMITS.game}
				placeholder="Search or type a game"
				autoCorrect={false}
			/>
			{focus === "game" ? (
				<Suggestions items={games} onPick={set("game")} />
			) : null}
			<Field
				label="Amount"
				value={form.amount}
				onChangeText={set("amount")}
				onFocus={() => setFocus(null)}
				maxLength={LIVE_WIN_LIMITS.amount}
				placeholder="As customers will see it"
			/>
			{add.isError ? (
				<Text style={styles.error} accessibilityLiveRegion="polite">
					{errorText(add.error)}
				</Text>
			) : null}
			<Button
				label="Add win"
				busy={add.isPending}
				disabled={!ready}
				onPress={() => add.mutate({ ...form, customerId: player?.id ?? null })}
			/>
		</View>
	);
}

function Suggestions({
	items,
	onPick,
}: {
	items: readonly string[];
	onPick: (value: string) => void;
}) {
	if (items.length === 0) return null;
	return (
		<View style={styles.suggestions}>
			{items.map((s) => (
				<PressableScale
					key={s}
					onPress={() => onPick(s)}
					style={styles.suggestion}
					accessibilityRole="button"
					accessibilityLabel={`Use ${s}`}
				>
					<Text style={styles.suggestionText} numberOfLines={1}>
						{s}
					</Text>
				</PressableScale>
			))}
		</View>
	);
}

function PlayerSuggestions({
	customers,
	onPick,
}: {
	customers: readonly CustomerSummary[];
	onPick: (c: CustomerSummary) => void;
}) {
	if (customers.length === 0) return null;
	return (
		<View style={styles.suggestions}>
			{customers.map((c) => {
				// Same name twice: the email tells them apart.
				const twice = customers.some((o) => o.id !== c.id && o.name === c.name);
				return (
					<PressableScale
						key={c.id}
						onPress={() => onPick(c)}
						style={[styles.suggestion, styles.player]}
						accessibilityRole="button"
						accessibilityLabel={`Use ${c.name}, ${c.email}`}
					>
						<Avatar name={c.name} uri={c.avatarUrl} size={28} />
						<Text
							style={[styles.suggestionText, styles.shrink]}
							numberOfLines={1}
						>
							{twice ? `${c.name} · ${c.email}` : c.name}
						</Text>
					</PressableScale>
				);
			})}
		</View>
	);
}

function WinList({ wins }: { wins: readonly AgentLiveWin[] }) {
	const { user } = useInbox();
	const qc = useQueryClient();
	const haptics = useHaptics();
	const [target, setTarget] = useState<AgentLiveWin | null>(null);
	const remove = useMutation({
		mutationFn: deleteLiveWin,
		onSuccess: (_, id) => {
			haptics.play("commit");
			qc.setQueryData<AgentLiveWin[]>(inboxKeys.liveWins(user.id), (old) =>
				old?.filter((w) => w.id !== id),
			);
			setTarget(null);
		},
		onError: () => haptics.play("error"),
	});
	if (wins.length === 0) {
		return (
			<Text style={styles.muted}>No wins yet. Add the first one above.</Text>
		);
	}
	return (
		<View>
			{wins.map((w) => (
				<View key={w.id} style={styles.win}>
					<Avatar name={w.player} uri={w.avatarUrl} size={36} />
					<View style={styles.grow}>
						<Text style={text.body}>
							<Text style={text.bodyStrong}>{w.player}</Text> won{" "}
							<Text style={styles.amount}>{w.amount}</Text> on {w.game}
						</Text>
						<Text style={text.caption}>
							{new Date(w.createdAt).toLocaleString()}
							{w.createdBy ? ` · added by ${w.createdBy.name}` : ""}
						</Text>
					</View>
					<Button
						label="Delete"
						variant="quiet"
						accessibilityHint={`Deletes ${w.player}’s win on ${w.game}`}
						onPress={() => {
							remove.reset();
							setTarget(w);
						}}
					/>
				</View>
			))}
			<ConfirmDialog
				open={target !== null}
				title="Delete this win?"
				confirmLabel="Delete"
				busy={remove.isPending}
				error={remove.isError ? errorText(remove.error) : null}
				onConfirm={() => target && remove.mutate(target.id)}
				onCancel={() => setTarget(null)}
			>
				{target
					? `${target.player} won ${target.amount} on ${target.game}. It leaves the website and the customer app.`
					: ""}
			</ConfirmDialog>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	content: { padding: space[4], gap: space[6], paddingBottom: space[10] },
	section: { gap: space[3] },
	title: { fontSize: 18, lineHeight: 24 },
	muted: { ...text.body, fontSize: 14, color: color.ink2 },
	error: { ...text.body, color: color.error },
	grow: { flex: 1, minWidth: 0 },
	banner: { flexDirection: "row", alignItems: "center", gap: space[3] },
	suggestions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
	suggestion: {
		minHeight: MIN_TOUCH,
		maxWidth: "100%",
		justifyContent: "center",
		paddingHorizontal: space[3],
		borderRadius: radius.full,
		borderWidth: 1,
		borderColor: color.lineStrong,
		backgroundColor: color.surface,
	},
	player: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[2],
		paddingLeft: space[2],
	},
	shrink: { flexShrink: 1 },
	picked: { flexDirection: "row", alignItems: "center", gap: space[2] },
	suggestionText: { ...text.body, fontSize: 14 },
	win: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[2],
		paddingVertical: space[3],
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: color.line,
	},
	amount: { ...text.bodyStrong, color: color.accent },
});

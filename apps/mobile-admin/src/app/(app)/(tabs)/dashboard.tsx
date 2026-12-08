/**
 * Dashboard (plan §7b, docs/api/stats-v1.md): the web inbox's numbers on the phone,
 * read-only. Who texted us today / this week / this month against the same point of the
 * previous period, right now (waiting + longest wait, unread, unassigned), people per
 * day, busiest hours, first reply time, team this week. Polls every 60 s while the tab
 * is open; figures count up once on first open, bars grow from the baseline.
 * A switch under the header shows website Visitors instead (src/dashboard/Visitors.tsx).
 */
import { isApiError } from "@lqz/chat-core/api/client";
import type { Stats, StatsPeriod } from "@lqz/chat-core/api/schemas";
import { useHaptics } from "@lqz/mobile-kit";
import { color, radius, space, text } from "@lqz/mobile-kit/theme";
import { StateView } from "@lqz/mobile-kit/ui";
import { useQuery } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
	RefreshControl,
	ScrollView,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { Bars, CountUp, num, Section } from "../../../dashboard/parts";
import { VisitorsView } from "../../../dashboard/Visitors";
import { useInbox } from "../../../inbox/InboxProvider";
import { countsQuery, statsQuery } from "../../../inbox/inboxQueries";
import {
	browserTimeZone,
	dayDate,
	delta,
	formatDuration,
	hourLabel,
	peakIndex,
} from "../../../lib/stats";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { TopTabs } from "../../../ui/TopTabs";

const VIEWS = [
	{ key: "chats", label: "Chats" },
	{ key: "visitors", label: "Visitors" },
] as const;
type DashboardView = (typeof VIEWS)[number]["key"];
const dayFmt = new Intl.DateTimeFormat(undefined, {
	weekday: "short",
	day: "numeric",
	month: "short",
});

export default function DashboardScreen() {
	const { user } = useInbox();
	const [tz] = useState(browserTimeZone);
	const [focused, setFocused] = useState(true);
	const [view, setView] = useState<DashboardView>("chats");
	useFocusEffect(
		useCallback(() => {
			setFocused(true);
			return () => setFocused(false);
		}, []),
	);
	const stats = useQuery({
		...statsQuery(user.id, tz),
		refetchInterval: focused && view === "chats" ? 60_000 : false,
	});
	const counts = useQuery(countsQuery(user.id));
	const haptics = useHaptics();
	const [refreshing, setRefreshing] = useState(false);

	const refresh = async () => {
		setRefreshing(true);
		haptics.play("threshold");
		try {
			await Promise.all([stats.refetch(), counts.refetch()]);
		} finally {
			setRefreshing(false);
		}
	};

	return (
		<View style={styles.screen}>
			<ScreenHeader
				title="Dashboard"
				subtitle={
					view === "chats" && stats.data
						? `Updated ${new Date(stats.data.generatedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`
						: view === "visitors"
							? "Website visits"
							: null
				}
			/>
			<TopTabs
				items={VIEWS}
				selected={view}
				onSelect={setView}
				label="Numbers to show"
			/>
			{view === "visitors" ? (
				<VisitorsView tz={tz} polling={focused} />
			) : stats.data ? (
				<ScrollView
					contentContainerStyle={styles.content}
					refreshControl={
						<RefreshControl
							refreshing={refreshing}
							onRefresh={() => void refresh()}
							tintColor={color.accent}
							colors={[color.accent]}
							progressBackgroundColor={color.bg2}
						/>
					}
				>
					<Body
						stats={stats.data}
						unread={counts.data?.unread}
						unassigned={counts.data?.unassigned}
						myId={user.id}
					/>
				</ScrollView>
			) : stats.isError ? (
				<StateView
					kind="error"
					title="Couldn’t load the numbers"
					message={
						isApiError(stats.error) && !stats.error.isUnavailable
							? stats.error.message
							: "Check the connection and try again."
					}
					onRetry={() => void stats.refetch()}
				/>
			) : (
				<StateView kind="loading" title="Loading numbers" />
			)}
		</View>
	);
}

function Body({
	stats,
	unread,
	unassigned,
	myId,
}: {
	stats: Stats;
	unread: number | undefined;
	unassigned: number | undefined;
	myId: string;
}) {
	const waitingFor = stats.waiting.oldestSince
		? formatDuration(
				(Date.parse(stats.generatedAt) -
					Date.parse(stats.waiting.oldestSince)) /
					1000,
			)
		: null;
	return (
		<>
			<Section title="Who texted us">
				<Period
					title="Today"
					period={stats.today}
					vs="same time yesterday"
					hero
				/>
				<View style={styles.two}>
					<Period
						title="This week"
						period={stats.week}
						vs="same point last week"
					/>
					<Period
						title="This month"
						period={stats.month}
						vs="same point last month"
					/>
				</View>
				{stats.totalCustomers === 0 ? (
					<Text style={styles.muted}>
						No one has texted yet. These numbers fill in as customers start
						chatting.
					</Text>
				) : null}
			</Section>

			<Section title="Right now">
				<View style={styles.grid}>
					<NowCell
						label="Waiting for a reply"
						value={stats.waiting.conversations}
						note={
							waitingFor ? `Longest ${waitingFor}` : "Everyone has an answer"
						}
						tone={stats.waiting.conversations > 0 ? "warning" : "success"}
					/>
					<NowCell label="Unread" value={unread} />
					<NowCell label="Unassigned" value={unassigned} />
					<NowCell
						label="Customers, all time"
						value={stats.totalCustomers}
						note="Have sent a message"
					/>
				</View>
			</Section>

			<Section title="People who texted us" note="Last 30 days">
				<Bars
					values={stats.daily.map((d) => d.customers)}
					label={`People who texted us per day, last 30 days. Today: ${stats.daily[stats.daily.length - 1]?.customers ?? 0}.`}
					highlightLast
				/>
				<View style={styles.axis}>
					<Text style={text.caption}>
						{stats.daily[0] ? dayFmt.format(dayDate(stats.daily[0].date)) : ""}
					</Text>
					<Text style={text.caption}>Today</Text>
				</View>
			</Section>

			<Section title="Busiest hours" note="Customer messages · last 30 days">
				<HourlyChart hourly={stats.hourly} />
			</Section>

			<Section title="First reply time">
				{(
					[
						["Today", stats.today],
						["This week", stats.week],
						["This month", stats.month],
					] as const
				).map(([label, p]) => (
					<View key={label} style={styles.replyRow}>
						<Text style={[text.body, styles.grow]}>{label}</Text>
						<View style={styles.right}>
							<Text style={text.bodyStrong}>
								{p.medianFirstReplySeconds === null
									? "—"
									: formatDuration(p.medianFirstReplySeconds)}
							</Text>
							<Text style={text.caption}>
								{p.waits === 0
									? "No one waited"
									: `${num(p.answered)} of ${num(p.waits)} answered`}
							</Text>
						</View>
					</View>
				))}
				<Text style={styles.muted}>
					Median time from a customer’s message to the team’s next reply.
				</Text>
			</Section>

			<Section title="Team this week">
				{stats.agents.length === 0 ? (
					<Text style={styles.muted}>No replies this week yet.</Text>
				) : (
					stats.agents.map((a) => (
						<View key={a.id} style={styles.replyRow}>
							<Text style={[text.body, styles.grow]} numberOfLines={1}>
								{a.id === myId ? `${a.name} (you)` : a.name}
							</Text>
							<Text style={text.caption}>
								{num(a.conversations)} chats · {num(a.messages)} messages
							</Text>
						</View>
					))
				)}
			</Section>
		</>
	);
}

function Period({
	title,
	period,
	vs,
	hero = false,
}: {
	title: string;
	period: StatsPeriod;
	vs: string;
	hero?: boolean;
}) {
	const d = delta(period.customers, period.previousCustomers);
	return (
		<View style={[styles.card, hero && styles.hero, !hero && styles.grow]}>
			<Text style={text.label}>{title}</Text>
			<Text
				style={[styles.figure, hero && styles.heroFigure]}
				accessibilityLabel={`${period.customers} ${period.customers === 1 ? "person" : "people"} texted us`}
			>
				<CountUp id={title} value={period.customers} />
			</Text>
			<Text style={text.caption}>
				{period.customers === 1 ? "person" : "people"} texted us
			</Text>
			<Text
				style={[
					text.caption,
					d.direction === "up" && { color: color.success },
					d.direction === "down" && { color: color.warning },
				]}
			>
				{d.direction === "same"
					? `Same as the ${vs}`
					: `${d.direction === "up" ? "▲" : "▼"} ${num(Math.abs(d.diff))} vs the ${vs}`}
			</Text>
			<View style={styles.facts}>
				<Text style={text.caption}>New {num(period.newCustomers)}</Text>
				<Text style={text.caption}>In {num(period.customerMessages)}</Text>
				<Text style={text.caption}>Replies {num(period.teamMessages)}</Text>
			</View>
		</View>
	);
}

function NowCell({
	label,
	value,
	note,
	tone,
}: {
	label: string;
	value: number | undefined;
	note?: string;
	tone?: "warning" | "success";
}) {
	return (
		<View style={[styles.card, styles.cell]}>
			<View style={styles.cellHead}>
				{tone ? (
					<View
						style={[
							styles.dot,
							{
								backgroundColor:
									tone === "warning" ? color.warning : color.success,
							},
						]}
					/>
				) : null}
				<Text style={[text.caption, styles.grow]} numberOfLines={2}>
					{label}
				</Text>
			</View>
			<Text style={styles.figure}>
				{value === undefined ? "—" : num(value)}
			</Text>
			{note ? <Text style={text.caption}>{note}</Text> : null}
		</View>
	);
}

function HourlyChart({ hourly }: { hourly: number[] }) {
	const peak = peakIndex(hourly);
	return (
		<>
			<Bars
				values={hourly}
				highlight={peak}
				label={
					peak === null
						? "No customer messages in the last 30 days."
						: `Customer messages by hour of day, last 30 days. Busiest ${hourLabel(peak)} to ${hourLabel((peak + 1) % 24)}.`
				}
			/>
			<View style={styles.axis}>
				<Text style={text.caption}>00:00</Text>
				<Text style={text.caption}>12:00</Text>
				<Text style={text.caption}>23:00</Text>
			</View>
			<Text style={styles.muted}>
				{peak === null
					? "No customer messages yet."
					: `Busiest: ${hourLabel(peak)}–${hourLabel((peak + 1) % 24)}`}
			</Text>
		</>
	);
}

const styles = StyleSheet.create({
	screen: { flex: 1, backgroundColor: color.bg },
	content: { padding: space[4], gap: space[6], paddingBottom: space[10] },
	muted: { ...text.body, fontSize: 14, color: color.ink2 },
	two: { flexDirection: "row", gap: space[3] },
	grow: { flex: 1 },
	card: {
		gap: 2,
		padding: space[3],
		borderRadius: radius.lg,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.bg2,
	},
	hero: { borderColor: color.lineStrong },
	figure: {
		fontFamily: text.display.fontFamily,
		fontSize: 28,
		lineHeight: 34,
		color: color.ink,
		fontVariant: ["tabular-nums"],
	},
	heroFigure: { fontSize: 40, lineHeight: 46, color: color.accent },
	facts: {
		flexDirection: "row",
		flexWrap: "wrap",
		columnGap: space[3],
		marginTop: space[1],
	},
	grid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
	cell: { flexBasis: "46%", flexGrow: 1 },
	cellHead: { flexDirection: "row", alignItems: "center", gap: space[1] },
	dot: { width: 8, height: 8, borderRadius: 4 },
	axis: { flexDirection: "row", justifyContent: "space-between" },
	replyRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: space[3],
		paddingVertical: space[2],
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
	},
	right: { alignItems: "flex-end" },
});

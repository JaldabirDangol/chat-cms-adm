/**
 * Dashboard → Visitors (docs/api/visitors-v1.md): the web inbox's Visitors page on the
 * phone, read-only. Last 7 / 30 / 90 days: visitors, first-time visitors, page views,
 * visitors per day, countries, what customers text from, devices, sources, browsers,
 * systems, top pages. Polls every 60 s while shown.
 */
import { isApiError } from "@lqz/chat-core/api/client";
import {
	type VisitorPeriod,
	type VisitorStats,
	visitorPeriods,
} from "@lqz/chat-core/api/schemas";
import { countryName, deviceName, share } from "@lqz/chat-core/chat/visitors";
import { useHaptics } from "@lqz/mobile-kit";
import { color, MIN_TOUCH, radius, space, text } from "@lqz/mobile-kit/theme";
import { StateView } from "@lqz/mobile-kit/ui";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import {
	Pressable,
	RefreshControl,
	ScrollView,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { useInbox } from "../inbox/InboxProvider";
import { visitorsQuery } from "../inbox/inboxQueries";
import { dayDate, delta } from "../lib/stats";
import { PeriodPicker } from "../ui/PeriodPicker";
import { Bars, CountUp, num, Section } from "./parts";

const dayFmt = new Intl.DateTimeFormat(undefined, {
	day: "numeric",
	month: "short",
});
const plural = (n: number, one: string, many: string) =>
	`${num(n)} ${n === 1 ? one : many}`;

export function VisitorsView({
	tz,
	polling,
}: {
	tz: string;
	/** The Dashboard tab is open: refresh every 60 s. */
	polling: boolean;
}) {
	const { user } = useInbox();
	const [days, setDays] = useState<VisitorPeriod>(30);
	const stats = useQuery({
		...visitorsQuery(user.id, tz, days),
		refetchInterval: polling ? 60_000 : false,
	});
	const haptics = useHaptics();
	const [refreshing, setRefreshing] = useState(false);

	const refresh = async () => {
		setRefreshing(true);
		haptics.play("threshold");
		try {
			await stats.refetch();
		} finally {
			setRefreshing(false);
		}
	};

	if (!stats.data) {
		return stats.isError ? (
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
		);
	}
	return (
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
			<PeriodPicker
				periods={visitorPeriods}
				selected={days}
				onSelect={setDays}
			/>
			<View style={stats.isPlaceholderData && styles.stale}>
				<Body stats={stats.data} />
			</View>
		</ScrollView>
	);
}

function Body({ stats }: { stats: VisitorStats }) {
	const period = `Last ${stats.days} days`;
	const last = stats.daily.length - 1;
	return (
		<View style={styles.body}>
			<View style={styles.grid}>
				<Figure
					id="vis-today"
					label="Visitors today"
					value={stats.today.visitors}
					note={deltaText(
						stats.today.visitors,
						stats.today.previousVisitors,
						"same time yesterday",
					)}
					hero
				/>
				<Figure
					id={`vis-${stats.days}`}
					label={`Visitors, ${stats.days} days`}
					value={stats.visitors}
					note={deltaText(
						stats.visitors,
						stats.previousVisitors,
						`previous ${stats.days} days`,
					)}
				/>
				<Figure
					id="vis-new"
					label="First-time visitors"
					value={stats.newVisitors}
					note={`${share(stats.newVisitors, stats.visitors)} of visitors`}
				/>
				<Figure
					id="vis-views"
					label="Pages viewed"
					value={stats.pageViews}
					note={
						stats.visitors > 0
							? `${(stats.pageViews / stats.visitors).toFixed(1)} per visitor`
							: "No visits yet"
					}
				/>
			</View>

			<Section title="Visitors per day" note={period}>
				{stats.daily.every((d) => d.visitors === 0) ? (
					<Text style={styles.muted}>
						No visits recorded yet. Each day’s count shows up here.
					</Text>
				) : (
					<>
						<Bars
							values={stats.daily.map((d) => d.visitors)}
							label={`Visitors per day, ${period.toLowerCase()}. Today: ${stats.daily[last]?.visitors ?? 0}.`}
							highlightLast
						/>
						<View style={styles.axis}>
							<Text style={text.caption}>
								{stats.daily[0]
									? dayFmt.format(dayDate(stats.daily[0].date))
									: ""}
							</Text>
							<Text style={text.caption}>Today</Text>
						</View>
					</>
				)}
			</Section>

			<Section title="Countries" note={period}>
				<Breakdown
					rows={stats.countries.map((c) => ({
						name: countryName(c.name),
						value: c.visitors,
					}))}
					total={stats.visitors}
				/>
				<Text style={text.caption}>
					Estimated from the time zone set on the visitor’s device.
				</Text>
			</Section>

			<Section title="What customers text from" note={period}>
				<Texting texting={stats.texting} />
			</Section>

			<Section title="Devices" note={period}>
				<Breakdown
					rows={stats.devices.map((d) => ({
						name: deviceName(d.name),
						value: d.visitors,
					}))}
					total={stats.visitors}
				/>
			</Section>

			<Section title="Where they came from" note={period}>
				<Breakdown
					rows={stats.sources.map((s) => ({
						name: s.name ?? "Direct or unknown",
						value: s.visitors,
					}))}
					total={stats.visitors}
				/>
			</Section>

			<Section title="Most visited pages" note={period}>
				<Breakdown
					rows={stats.pages.map((p) => ({
						name: p.path === "/" ? "/ (home)" : p.path,
						value: p.visitors,
						detail: plural(p.views, "view", "views"),
					}))}
					total={stats.visitors}
				/>
			</Section>

			<Section title="Browsers" note={period}>
				<Breakdown
					rows={stats.browsers.map((b) => ({
						name: b.name ?? "Unknown",
						value: b.visitors,
					}))}
					total={stats.visitors}
				/>
			</Section>

			<Section title="Systems" note={period}>
				<Breakdown
					rows={stats.systems.map((s) => ({
						name: s.name ?? "Unknown",
						value: s.visitors,
					}))}
					total={stats.visitors}
				/>
			</Section>

			<Text style={text.caption}>
				A visitor is one browser, so the same person on a phone and a computer
				counts twice.
			</Text>
		</View>
	);
}

function deltaText(current: number, previous: number, vs: string): string {
	const d = delta(current, previous);
	return d.direction === "same"
		? `Same as the ${vs}`
		: `${d.direction === "up" ? "▲" : "▼"} ${num(Math.abs(d.diff))} vs the ${vs}`;
}

function Figure({
	id,
	label,
	value,
	note,
	hero = false,
}: {
	id: string;
	label: string;
	value: number;
	note: string;
	hero?: boolean;
}) {
	return (
		<View style={[styles.card, styles.cell]}>
			<Text style={text.caption} numberOfLines={2}>
				{label}
			</Text>
			<Text
				style={[styles.figure, hero && styles.heroFigure]}
				accessibilityLabel={`${label}: ${num(value)}`}
			>
				<CountUp id={id} value={value} />
			</Text>
			<Text
				style={[
					text.caption,
					note.startsWith("▲") && { color: color.success },
					note.startsWith("▼") && { color: color.warning },
				]}
			>
				{note}
			</Text>
		</View>
	);
}

type Row = { name: string; value: number; detail?: string };

/** Visitors per name with their share of all visitors; long lists open on request. */
function Breakdown({ rows, total }: { rows: Row[]; total: number }) {
	const [all, setAll] = useState(false);
	if (rows.length === 0) {
		return <Text style={styles.muted}>No visits in this period.</Text>;
	}
	const shown = all ? rows : rows.slice(0, 6);
	return (
		<View>
			{shown.map((r) => (
				<ShareRow
					key={r.name}
					name={r.name}
					right={
						<>
							{r.detail ? <Text style={text.caption}>{r.detail}</Text> : null}
							<Text style={styles.value}>{num(r.value)}</Text>
						</>
					}
					value={r.value}
					total={total}
					label={`${r.name}: ${plural(r.value, "visitor", "visitors")}, ${share(r.value, total)}`}
				/>
			))}
			{rows.length > 6 ? (
				<Pressable
					onPress={() => setAll((v) => !v)}
					style={styles.more}
					accessibilityRole="button"
				>
					<Text style={styles.moreText}>
						{all ? "Show fewer" : `Show all ${num(rows.length)}`}
					</Text>
				</Pressable>
			) : null}
		</View>
	);
}

function ShareRow({
	name,
	right,
	value,
	total,
	label,
}: {
	name: string;
	right: ReactNode;
	value: number;
	total: number;
	label: string;
}) {
	return (
		<View style={styles.row} accessible accessibilityLabel={label}>
			<View style={styles.rowHead}>
				<Text style={[text.body, styles.grow]} numberOfLines={1}>
					{name}
				</Text>
				{right}
				<Text style={[text.caption, styles.pct]}>{share(value, total)}</Text>
			</View>
			<View style={styles.meter}>
				<View
					style={[
						styles.meterFill,
						{ width: `${total > 0 ? (value / total) * 100 : 0}%` },
					]}
				/>
			</View>
		</View>
	);
}

function Texting({ texting }: { texting: VisitorStats["texting"] }) {
	const { web, app, bothCustomers, unknownMessages } = texting;
	const total = web.messages + app.messages;
	return (
		<>
			{total === 0 ? (
				<Text style={styles.muted}>No messages recorded in this period.</Text>
			) : (
				<View>
					{(
						[
							["Website", web],
							["Mobile app", app],
						] as const
					).map(([name, c]) => (
						<ShareRow
							key={name}
							name={name}
							right={
								<Text style={text.caption}>
									{plural(c.customers, "customer", "customers")} ·{" "}
									{plural(c.messages, "message", "messages")}
								</Text>
							}
							value={c.messages}
							total={total}
							label={`${name}: ${plural(c.customers, "customer", "customers")}, ${plural(c.messages, "message", "messages")}, ${share(c.messages, total)}`}
						/>
					))}
				</View>
			)}
			{bothCustomers > 0 ? (
				<Text style={text.caption}>
					{plural(bothCustomers, "customer", "customers")} used both.
				</Text>
			) : null}
			{unknownMessages > 0 ? (
				<Text style={text.caption}>
					Not included: {plural(unknownMessages, "message", "messages")} sent
					before this was recorded.
				</Text>
			) : null}
		</>
	);
}

const styles = StyleSheet.create({
	content: { paddingBottom: space[10] },
	stale: { opacity: 0.6 },
	body: { padding: space[4], paddingTop: space[2], gap: space[6] },
	muted: { ...text.body, fontSize: 14, color: color.ink2 },
	grow: { flex: 1, minWidth: 0 },
	grid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
	card: {
		gap: 2,
		padding: space[3],
		borderRadius: radius.lg,
		borderWidth: 1,
		borderColor: color.line,
		backgroundColor: color.bg2,
	},
	cell: { flexBasis: "46%", flexGrow: 1 },
	figure: {
		fontFamily: text.display.fontFamily,
		fontSize: 28,
		lineHeight: 34,
		color: color.ink,
		fontVariant: ["tabular-nums"],
	},
	heroFigure: { color: color.accent },
	axis: { flexDirection: "row", justifyContent: "space-between" },
	row: {
		gap: space[1],
		paddingVertical: space[2],
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: color.line,
	},
	rowHead: { flexDirection: "row", alignItems: "baseline", gap: space[2] },
	value: { ...text.bodyStrong, fontVariant: ["tabular-nums"] },
	pct: { width: 36, textAlign: "right", fontVariant: ["tabular-nums"] },
	meter: {
		height: 4,
		borderRadius: 2,
		overflow: "hidden",
		backgroundColor: color.line,
	},
	meterFill: { height: "100%", borderRadius: 2, backgroundColor: color.violet },
	more: { minHeight: MIN_TOUCH, justifyContent: "center" },
	moreText: { ...text.body, fontSize: 14, color: color.accent2 },
});

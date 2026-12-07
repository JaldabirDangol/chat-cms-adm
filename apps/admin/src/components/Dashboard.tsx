import type { Stats, StatsPeriod } from "@lqz/chat-core/api/schemas";
import { Avatar } from "@lqz/chat-ui/Avatar";
import { CountUp } from "@lqz/chat-ui/CountUp";
import { RotateIcon } from "@lqz/chat-ui/icons";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type CSSProperties, type ReactNode, useMemo, useState } from "react";
import { countsQuery, statsQuery } from "#/lib/inboxQueries";
import {
	browserTimeZone,
	dayDate,
	delta,
	formatDuration,
	hourLabel,
	niceTicks,
	peakIndex,
} from "#/lib/stats";
import { useInbox } from "./InboxProvider";

const timeFmt = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const dayFmt = new Intl.DateTimeFormat(undefined, {
	weekday: "short",
	day: "numeric",
	month: "short",
});
const shortDayFmt = new Intl.DateTimeFormat(undefined, {
	day: "numeric",
	month: "short",
});
const monthFmt = new Intl.DateTimeFormat(undefined, { month: "long" });
const num = (n: number) => n.toLocaleString();

/** Who texted us and how fast we answered (docs/api/stats-v1.md). */
export function Dashboard() {
	const { user } = useInbox();
	const tz = useMemo(browserTimeZone, []);
	const stats = useQuery(statsQuery(user.id, tz));

	return (
		<div className="min-h-0 flex-1 overflow-y-auto">
			<div className="enter mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
				<header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-line pb-6">
					<div>
						<p className="label">Overview</p>
						<h1 className="mt-2 font-display text-[clamp(1.75rem,3vw,2.25rem)] leading-tight font-semibold tracking-tight">
							Dashboard
						</h1>
					</div>
					<div className="flex items-center gap-3 font-mono text-[0.6875rem] text-ink-2">
						<span>{tz.replace(/_/g, " ")}</span>
						{stats.data && (
							<>
								<span aria-hidden="true">·</span>
								<span>
									{stats.isRefetchError
										? "Couldn’t refresh"
										: `Updated ${timeFmt.format(new Date(stats.data.generatedAt))}`}
								</span>
							</>
						)}
						<button
							type="button"
							onClick={() => void stats.refetch()}
							disabled={stats.isFetching}
							aria-label="Refresh numbers"
							title="Refresh"
							className="grid size-11 place-items-center rounded-md text-ink-2 transition-colors hover:bg-surface hover:text-ink disabled:opacity-50"
						>
							<RotateIcon
								className={`size-4 ${stats.isFetching ? "animate-spin" : ""}`}
							/>
						</button>
					</div>
				</header>

				{stats.isPending ? (
					<DashboardSkeleton />
				) : stats.isError && !stats.data ? (
					<div
						role="alert"
						className="frame mt-10 p-8 text-center text-sm text-ink-2"
					>
						<p className="font-display text-lg text-ink">
							Couldn’t load the numbers.
						</p>
						<p className="mt-1">Check the connection and try again.</p>
						<button
							type="button"
							onClick={() => void stats.refetch()}
							className="mt-4 min-h-11 rounded-md border border-line-strong px-4 text-ink hover:bg-surface"
						>
							Retry
						</button>
					</div>
				) : (
					<DashboardBody stats={stats.data} />
				)}
			</div>
		</div>
	);
}

function DashboardBody({ stats }: { stats: Stats }) {
	const { user } = useInbox();
	const counts = useQuery(countsQuery(user.id));
	const empty = stats.totalCustomers === 0;

	return (
		<>
			<section aria-labelledby="dash-who" className="mt-8">
				<SectionHead id="dash-who" index="01" title="Who texted us" />
				<div className="grid gap-px overflow-hidden rounded-md border border-line bg-line lg:grid-cols-[1.35fr_1fr]">
					<div className="frame velvet bg-bg p-6 sm:p-8">
						<PeriodFigure
							hero
							title="Today"
							period={stats.today}
							vs="same time yesterday"
						/>
					</div>
					<div className="grid gap-px bg-line">
						<div className="bg-bg p-6">
							<PeriodFigure
								title="This week"
								since={`Since ${dayFmt.format(new Date(stats.week.from))}`}
								period={stats.week}
								vs="same point last week"
							/>
						</div>
						<div className="bg-bg p-6">
							<PeriodFigure
								title={`This month · ${monthFmt.format(new Date(stats.generatedAt))}`}
								period={stats.month}
								vs="same point last month"
							/>
						</div>
					</div>
				</div>
				{empty && (
					<p className="mt-4 text-sm text-ink-2">
						No one has texted yet. These numbers fill in as customers start
						chatting on the website.
					</p>
				)}
			</section>

			<section aria-labelledby="dash-now" className="mt-12">
				<SectionHead id="dash-now" index="02" title="Right now" />
				<div className="stagger grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line md:grid-cols-4">
					<NowCell
						label="Waiting for a reply"
						value={stats.waiting.conversations}
						dot={stats.waiting.conversations > 0 ? "bg-warning" : "bg-success"}
						note={
							stats.waiting.oldestSince
								? `Longest ${formatDuration((Date.parse(stats.generatedAt) - Date.parse(stats.waiting.oldestSince)) / 1000)}`
								: "Everyone has an answer"
						}
					/>
					<NowCell
						label="Unread"
						value={counts.data?.unread}
						note="Open in inbox"
						to="unread"
					/>
					<NowCell
						label="Unassigned"
						value={counts.data?.unassigned}
						note="Open in inbox"
						to="unassigned"
					/>
					<NowCell
						label="Customers, all time"
						value={stats.totalCustomers}
						note="Have sent a message"
					/>
				</div>
			</section>

			<section aria-labelledby="dash-daily" className="mt-12">
				<SectionHead
					id="dash-daily"
					index="03"
					title="People who texted us"
					note="Last 30 days"
				/>
				<div className="rounded-md border border-line p-4 sm:p-6">
					<DailyChart daily={stats.daily} />
				</div>
			</section>

			<div className="mt-12 grid gap-12 lg:grid-cols-[1.4fr_1fr] lg:gap-8">
				<section aria-labelledby="dash-hours">
					<SectionHead
						id="dash-hours"
						index="04"
						title="Busiest hours"
						note="Customer messages · last 30 days"
					/>
					<div className="rounded-md border border-line p-4 sm:p-6">
						<HourlyChart hourly={stats.hourly} />
					</div>
				</section>

				<section aria-labelledby="dash-reply">
					<SectionHead id="dash-reply" index="05" title="First reply time" />
					<div className="rounded-md border border-line">
						<dl className="divide-y divide-line">
							{(
								[
									["Today", stats.today],
									["This week", stats.week],
									["This month", stats.month],
								] as const
							).map(([label, p]) => (
								<div
									key={label}
									className="flex items-baseline justify-between gap-4 px-5 py-4"
								>
									<dt className="text-sm text-ink-2">{label}</dt>
									<dd className="text-right">
										<span className="text-xl font-semibold tracking-tight">
											{p.medianFirstReplySeconds === null
												? "—"
												: formatDuration(p.medianFirstReplySeconds)}
										</span>
										<span className="mt-0.5 block font-mono text-[0.6875rem] text-ink-2">
											{p.waits === 0
												? "No one waited"
												: `${num(p.answered)} of ${num(p.waits)} answered`}
										</span>
									</dd>
								</div>
							))}
						</dl>
					</div>
					<p className="mt-3 text-xs text-ink-2">
						Median time from a customer’s message to the team’s next reply.
					</p>
				</section>
			</div>

			<section aria-labelledby="dash-team" className="mt-12">
				<SectionHead
					id="dash-team"
					index="06"
					title="Team this week"
					note={`Since ${dayFmt.format(new Date(stats.week.from))}`}
				/>
				<TeamTable agents={stats.agents} currentId={user.id} />
			</section>
		</>
	);
}

function SectionHead({
	id,
	index,
	title,
	note,
}: {
	id: string;
	index: string;
	title: string;
	note?: string;
}) {
	return (
		<div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
			<h2 id={id} className="label">
				<span aria-hidden="true">[ {index} ] </span>
				{title}
			</h2>
			{note && <p className="font-mono text-[0.6875rem] text-ink-2">{note}</p>}
		</div>
	);
}

function PeriodFigure({
	title,
	since,
	period,
	vs,
	hero = false,
}: {
	title: string;
	since?: string;
	period: StatsPeriod;
	vs: string;
	hero?: boolean;
}) {
	return (
		<div className="flex h-full flex-col">
			<div className="flex flex-wrap items-baseline justify-between gap-x-3">
				<h3 className={hero ? "font-display text-lg font-bold" : "text-sm"}>
					{title}
				</h3>
				{since && (
					<span className="font-mono text-[0.6875rem] text-ink-2">{since}</span>
				)}
			</div>
			<p
				className={`font-semibold tracking-tight ${hero ? "mt-5 text-[clamp(3rem,7vw,4.5rem)] leading-none" : "mt-2 text-4xl"}`}
			>
				<CountUp value={period.customers} format={num} />
				<span className="sr-only">
					{period.customers === 1 ? " person" : " people"} texted us
				</span>
			</p>
			<DeltaLine
				current={period.customers}
				previous={period.previousCustomers}
				vs={vs}
			/>
			<dl
				className={`flex flex-wrap gap-x-6 gap-y-2 text-sm ${hero ? "mt-auto pt-8" : "mt-4"}`}
			>
				<Fact label="New">{num(period.newCustomers)}</Fact>
				<Fact label="Messages in">{num(period.customerMessages)}</Fact>
				<Fact label="Replies sent">{num(period.teamMessages)}</Fact>
			</dl>
		</div>
	);
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex items-baseline gap-2">
			<dt className="text-ink-2">{label}</dt>
			<dd className="font-medium">{children}</dd>
		</div>
	);
}

export function DeltaLine({
	current,
	previous,
	vs,
}: {
	current: number;
	previous: number;
	vs: string;
}) {
	const d = delta(current, previous);
	return (
		<p
			title={`${num(previous)} at the ${vs}`}
			className={`mt-2 flex items-center gap-1.5 text-xs ${d.direction === "up" ? "text-success" : "text-ink-2"}`}
		>
			{d.direction !== "same" && (
				<svg
					viewBox="0 0 10 10"
					className={`size-2.5 fill-current ${d.direction === "down" ? "rotate-180" : ""}`}
					aria-hidden="true"
				>
					<path d="M5 1l4 7H1z" />
				</svg>
			)}
			<span>
				{d.direction === "same"
					? `Same as ${vs}`
					: `${d.diff > 0 ? "+" : "−"}${num(Math.abs(d.diff))} vs ${vs}`}
			</span>
		</p>
	);
}

function NowCell({
	label,
	value,
	note,
	dot,
	to,
}: {
	label: string;
	value: number | undefined;
	note: string;
	dot?: string;
	to?: "unread" | "unassigned";
}) {
	const body = (
		<>
			<span className="flex items-center gap-2 text-sm text-ink-2">
				{dot && <span className={`size-1.5 rounded-full ${dot}`} />}
				{label}
			</span>
			<span className="mt-3 block text-3xl font-semibold tracking-tight">
				{value === undefined ? "—" : <CountUp value={value} format={num} />}
			</span>
			<span
				className={`mt-1 block font-mono text-[0.6875rem] ${to ? "text-accent-2 group-hover:underline" : "text-ink-2"}`}
			>
				{note}
				{to && <span aria-hidden="true"> →</span>}
			</span>
		</>
	);
	const cls = "block bg-bg p-5";
	return to ? (
		<Link
			to="/"
			search={{ view: to }}
			className={`group ${cls} transition-colors hover:bg-bg-2`}
		>
			{body}
		</Link>
	) : (
		<div className={cls}>{body}</div>
	);
}

export type Bar = {
	key: string;
	value: number;
	/** Axis label under the bar; most bars have none. */
	tick?: string;
	tooltip: ReactNode;
	highlight?: boolean;
};

/**
 * Single-series column chart: neutral bars, the highlighted one in the accent,
 * hairline grid, per-column hover tooltip. Exact values live in a table.
 */
export function BarChart({
	bars,
	label,
	height = "h-48",
}: {
	bars: Bar[];
	label: string;
	height?: string;
}) {
	const [hover, setHover] = useState<number | null>(null);
	const ticks = niceTicks(Math.max(0, ...bars.map((b) => b.value)));
	const top = ticks.at(-1) ?? 1;
	const n = bars.length;
	const h = hover === null ? null : bars[hover];

	return (
		<div role="img" aria-label={label}>
			<div className={`relative ${height}`}>
				{ticks.map((t) => (
					<div
						key={t}
						aria-hidden="true"
						className="absolute right-0 left-8 border-t border-line"
						style={{ bottom: `${(t / top) * 100}%` }}
					>
						<span className="absolute top-0 -left-8 w-6 -translate-y-1/2 text-right font-mono text-[0.625rem] text-ink-2 tabular-nums">
							{t.toLocaleString()}
						</span>
					</div>
				))}
				<div
					aria-hidden="true"
					className="absolute inset-y-0 right-0 left-8 flex items-end gap-[2px]"
					onMouseLeave={() => setHover(null)}
				>
					{bars.map((b, i) => (
						// biome-ignore lint/a11y/noStaticElementInteractions: mouse-only hover preview; every value is in the table view
						<div
							key={b.key}
							className="flex h-full min-w-0 flex-1 items-end justify-center"
							onMouseEnter={() => setHover(i)}
						>
							<div
								className={`bar-grow w-full max-w-6 rounded-t-[4px] transition-colors ${b.highlight ? "bg-accent" : hover === i ? "bg-ink-2" : "bg-ink-2/40"}`}
								style={
									{
										height: `${(b.value / top) * 100}%`,
										"--i": i,
									} as CSSProperties
								}
							/>
						</div>
					))}
				</div>
				{h && hover !== null && (
					<div
						aria-hidden="true"
						className={`pointer-events-none absolute z-10 mb-2 rounded-md border border-line-strong bg-surface px-3 py-2 text-xs whitespace-nowrap shadow-lg ${hover < n / 6 ? "" : hover > (n * 5) / 6 ? "-translate-x-full" : "-translate-x-1/2"}`}
						style={{
							bottom: `${(h.value / top) * 100}%`,
							left: `calc(2rem + (100% - 2rem) * ${(hover + (hover < n / 6 ? 0 : hover > (n * 5) / 6 ? 1 : 0.5)) / n})`,
						}}
					>
						{h.tooltip}
					</div>
				)}
			</div>
			<div
				aria-hidden="true"
				className="mt-2 ml-8 flex gap-[2px] font-mono text-[0.625rem] text-ink-2"
			>
				{bars.map((b) => (
					<div key={b.key} className="relative h-4 min-w-0 flex-1">
						{b.tick && (
							<span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">
								{b.tick}
							</span>
						)}
					</div>
				))}
			</div>
		</div>
	);
}

export function DataTable({
	summary,
	head,
	rows,
}: {
	summary: string;
	head: string[];
	rows: (string | number)[][];
}) {
	return (
		<details className="group mt-4 text-sm">
			<summary className="inline-flex min-h-11 cursor-pointer items-center font-mono text-[0.6875rem] text-ink-2 hover:text-ink">
				{summary}
			</summary>
			<div className="mt-2 max-h-72 overflow-y-auto rounded-md border border-line">
				<table className="w-full text-left tabular-nums">
					<thead className="sticky top-0 bg-bg-2 text-ink-2">
						<tr>
							{head.map((c, i) => (
								<th
									key={c}
									scope="col"
									className={`px-3 py-2 font-normal ${i > 0 ? "text-right" : ""}`}
								>
									{c}
								</th>
							))}
						</tr>
					</thead>
					<tbody className="divide-y divide-line">
						{rows.map((r) => (
							<tr key={String(r[0])}>
								{r.map((c, i) => (
									<td
										key={`${r[0]}-${head[i]}`}
										className={`px-3 py-1.5 ${i > 0 ? "text-right" : ""}`}
									>
										{typeof c === "number" ? num(c) : c}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</details>
	);
}

function DailyChart({ daily }: { daily: Stats["daily"] }) {
	const total = daily.reduce((s, d) => s + d.customers, 0);
	const last = daily.length - 1;
	const bars: Bar[] = daily.map((d, i) => ({
		key: d.date,
		value: d.customers,
		highlight: i === last,
		tick:
			i === last
				? "Today"
				: (last - i) % 7 === 0 && last - i >= 7
					? shortDayFmt.format(dayDate(d.date))
					: undefined,
		tooltip: (
			<>
				<span className="text-ink-2">
					{i === last ? "Today" : dayFmt.format(dayDate(d.date))}
				</span>
				<span className="mt-0.5 block text-ink">
					{num(d.customers)} {d.customers === 1 ? "person" : "people"} ·{" "}
					{num(d.messages)} {d.messages === 1 ? "message" : "messages"}
				</span>
			</>
		),
	}));
	if (total === 0) {
		return (
			<EmptyChart text="No one texted in the last 30 days. Each day’s count shows up here." />
		);
	}
	return (
		<>
			<BarChart
				bars={bars}
				label={`People who texted us per day, last 30 days. Today: ${daily[last]?.customers ?? 0}.`}
			/>
			<DataTable
				summary="Show as table"
				head={["Day", "People", "Messages"]}
				rows={[...daily]
					.reverse()
					.map((d) => [
						dayFmt.format(dayDate(d.date)),
						d.customers,
						d.messages,
					])}
			/>
		</>
	);
}

function HourlyChart({ hourly }: { hourly: number[] }) {
	const peak = peakIndex(hourly);
	if (peak === null) {
		return <EmptyChart text="No messages in the last 30 days yet." />;
	}
	const bars: Bar[] = hourly.map((v, h) => ({
		key: `h${h}`,
		value: v,
		highlight: h === peak,
		tick: h % 6 === 0 ? hourLabel(h) : undefined,
		tooltip: (
			<>
				<span className="text-ink-2">
					{hourLabel(h)}–{hourLabel((h + 1) % 24)}
				</span>
				<span className="mt-0.5 block text-ink">
					{num(v)} {v === 1 ? "message" : "messages"}
				</span>
			</>
		),
	}));
	return (
		<>
			<p className="mb-5 text-sm">
				<span className="text-ink-2">Busiest:</span>{" "}
				<span className="font-medium">
					{hourLabel(peak)}–{hourLabel((peak + 1) % 24)}
				</span>
			</p>
			<BarChart
				bars={bars}
				height="h-36"
				label={`Customer messages by hour of day, last 30 days. Busiest ${hourLabel(peak)} to ${hourLabel((peak + 1) % 24)}.`}
			/>
			<DataTable
				summary="Show as table"
				head={["Hour", "Messages"]}
				rows={hourly.map((v, h) => [
					`${hourLabel(h)}–${hourLabel((h + 1) % 24)}`,
					v,
				])}
			/>
		</>
	);
}

export function EmptyChart({ text }: { text: string }) {
	return (
		<div className="velvet grid h-40 place-items-center px-6 text-center text-sm text-ink-2">
			{text}
		</div>
	);
}

function TeamTable({
	agents,
	currentId,
}: {
	agents: Stats["agents"];
	currentId: string;
}) {
	const max = Math.max(1, ...agents.map((a) => a.messages));
	if (agents.length === 0) {
		return (
			<p className="rounded-md border border-line p-5 text-sm text-ink-2">
				No agents have signed in yet.
			</p>
		);
	}
	return (
		<div className="overflow-x-auto rounded-md border border-line">
			<table className="w-full text-left text-sm">
				<thead className="text-ink-2">
					<tr className="border-b border-line">
						<th scope="col" className="py-3 pr-3 pl-4 font-normal sm:px-5">
							Agent
						</th>
						<th
							scope="col"
							className="px-3 py-3 text-right font-normal sm:w-2/5 sm:px-5 sm:text-left"
						>
							Replies<span className="hidden sm:inline"> sent</span>
						</th>
						<th
							scope="col"
							className="py-3 pr-4 pl-3 text-right font-normal sm:px-5"
						>
							<span className="sm:hidden">Chats</span>
							<span className="hidden sm:inline">Conversations</span>
						</th>
					</tr>
				</thead>
				<tbody className="divide-y divide-line">
					{agents.map((a) => (
						<tr key={a.id}>
							<td className="px-5 py-3">
								<span className="flex items-center gap-3">
									<Avatar
										name={a.name}
										src={a.avatarUrl}
										className="size-7 text-[0.625rem]"
									/>
									<span className="min-w-0 truncate">
										{a.name}
										{a.id === currentId && (
											<span className="ml-1.5 text-ink-2">(you)</span>
										)}
									</span>
								</span>
							</td>
							<td className="px-5 py-3">
								<span className="flex items-center gap-3">
									<span className="ml-auto w-10 text-right tabular-nums sm:ml-0">
										{num(a.messages)}
									</span>
									<span
										aria-hidden="true"
										className="hidden h-1 flex-1 overflow-hidden rounded-full bg-line sm:block"
									>
										<span
											className="block h-full rounded-full bg-ink-2/60"
											style={{ width: `${(a.messages / max) * 100}%` }}
										/>
									</span>
								</span>
							</td>
							<td className="px-5 py-3 text-right tabular-nums">
								{num(a.conversations)}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

function DashboardSkeleton() {
	return (
		<output
			aria-busy="true"
			aria-label="Loading numbers"
			className="mt-8 block"
		>
			<div className="skeleton h-3 w-32 rounded-sm" />
			<div className="mt-4 grid gap-px lg:grid-cols-[1.35fr_1fr]">
				<div className="skeleton h-64 rounded-md" />
				<div className="grid gap-3 lg:ml-3">
					<div className="skeleton h-32 rounded-md" />
					<div className="skeleton h-32 rounded-md" />
				</div>
			</div>
			<div className="mt-12 grid grid-cols-2 gap-3 md:grid-cols-4">
				{["a", "b", "c", "d"].map((k) => (
					<div key={k} className="skeleton h-28 rounded-md" />
				))}
			</div>
			<div className="skeleton mt-12 h-64 rounded-md" />
		</output>
	);
}

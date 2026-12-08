import {
	type VisitorPeriod,
	type VisitorStats,
	visitorPeriods,
} from "@lqz/chat-core/api/schemas";
import { countryName, deviceName, share } from "@lqz/chat-core/chat/visitors";
import { CountUp } from "@lqz/chat-ui/CountUp";
import { RotateIcon } from "@lqz/chat-ui/icons";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo, useState } from "react";
import { visitorsQuery } from "#/lib/inboxQueries";
import { browserTimeZone, dayDate } from "#/lib/stats";
import {
	type Bar,
	BarChart,
	DataTable,
	DeltaLine,
	EmptyChart,
} from "./Dashboard";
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
const num = (n: number) => n.toLocaleString();
const plural = (n: number, one: string, many: string) =>
	`${num(n)} ${n === 1 ? one : many}`;

/** Who visits the website, and what customers text from (docs/api/visitors-v1.md). */
export function Visitors() {
	const { user } = useInbox();
	const tz = useMemo(browserTimeZone, []);
	const [days, setDays] = useState<VisitorPeriod>(30);
	const stats = useQuery(visitorsQuery(user.id, tz, days));

	return (
		<div className="min-h-0 flex-1 overflow-y-auto">
			<div className="enter mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
				<header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-line pb-6">
					<div>
						<h1 className="font-display text-[clamp(1.75rem,3vw,2.25rem)] leading-tight font-semibold tracking-tight">
							Visitors
						</h1>
						<p className="mt-1 text-sm text-ink-2">
							{stats.isRefetchError
								? "Couldn’t refresh"
								: stats.data
									? `Updated ${timeFmt.format(new Date(stats.data.generatedAt))}`
									: "Website visits"}
						</p>
					</div>
					<div className="flex items-center gap-2">
						<fieldset className="flex rounded-md border border-line p-0.5">
							<legend className="sr-only">Period</legend>
							{visitorPeriods.map((d) => (
								<button
									key={d}
									type="button"
									aria-pressed={d === days}
									onClick={() => setDays(d)}
									className={`min-h-11 rounded-[4px] px-3 text-sm transition-colors ${d === days ? "bg-surface text-ink" : "text-ink-2 hover:text-ink"}`}
								>
									{d} days
								</button>
							))}
						</fieldset>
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

				{stats.data ? (
					<div
						aria-busy={stats.isPlaceholderData}
						className={`transition-opacity ${stats.isPlaceholderData ? "opacity-60" : ""}`}
					>
						<VisitorsBody stats={stats.data} />
					</div>
				) : stats.isError ? (
					<div
						role="alert"
						className="mt-10 rounded-md border border-line p-8 text-center text-sm text-ink-2"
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
					<output
						aria-busy="true"
						aria-label="Loading numbers"
						className="mt-8 block"
					>
						<div className="skeleton h-36 rounded-md" />
						<div className="skeleton mt-12 h-64 rounded-md" />
					</output>
				)}
			</div>
		</div>
	);
}

function VisitorsBody({ stats }: { stats: VisitorStats }) {
	const period = `Last ${stats.days} days`;
	return (
		<>
			<dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line lg:grid-cols-4">
				<Figure label="Visitors today" value={stats.today.visitors}>
					<DeltaLine
						current={stats.today.visitors}
						previous={stats.today.previousVisitors}
						vs="same time yesterday"
					/>
				</Figure>
				<Figure label={`Visitors, ${stats.days} days`} value={stats.visitors}>
					<DeltaLine
						current={stats.visitors}
						previous={stats.previousVisitors}
						vs={`previous ${stats.days} days`}
					/>
				</Figure>
				<Figure label="First-time visitors" value={stats.newVisitors}>
					<Note>{share(stats.newVisitors, stats.visitors)} of visitors</Note>
				</Figure>
				<Figure label="Pages viewed" value={stats.pageViews}>
					<Note>
						{stats.visitors > 0
							? `${(stats.pageViews / stats.visitors).toFixed(1)} per visitor`
							: "No visits yet"}
					</Note>
				</Figure>
			</dl>

			<Section id="vis-daily" title="Visitors per day" note={period}>
				<div className="rounded-md border border-line p-4 sm:p-6">
					<DailyVisitors daily={stats.daily} />
				</div>
			</Section>

			<div className="grid gap-x-8 lg:grid-cols-2">
				<Section id="vis-countries" title="Countries" note={period}>
					<Breakdown
						rows={stats.countries.map((c) => ({
							name: countryName(c.name),
							value: c.visitors,
						}))}
						total={stats.visitors}
					/>
					<p className="mt-3 text-xs text-ink-2">
						Estimated from the time zone set on the visitor’s device.
					</p>
				</Section>
				<Section
					id="vis-texting"
					title="What customers text from"
					note={period}
				>
					<Texting texting={stats.texting} />
				</Section>
				<Section id="vis-devices" title="Devices" note={period}>
					<Breakdown
						rows={stats.devices.map((d) => ({
							name: deviceName(d.name),
							value: d.visitors,
						}))}
						total={stats.visitors}
					/>
				</Section>
				<Section id="vis-sources" title="Where they came from" note={period}>
					<Breakdown
						rows={stats.sources.map((s) => ({
							name: s.name ?? "Direct or unknown",
							value: s.visitors,
						}))}
						total={stats.visitors}
					/>
				</Section>
				<Section id="vis-browsers" title="Browsers" note={period}>
					<Breakdown
						rows={stats.browsers.map((b) => ({
							name: b.name ?? "Unknown",
							value: b.visitors,
						}))}
						total={stats.visitors}
					/>
				</Section>
				<Section id="vis-systems" title="Systems" note={period}>
					<Breakdown
						rows={stats.systems.map((s) => ({
							name: s.name ?? "Unknown",
							value: s.visitors,
						}))}
						total={stats.visitors}
					/>
				</Section>
			</div>

			<Section id="vis-pages" title="Most visited pages" note={period}>
				<Breakdown
					rows={stats.pages.map((p) => ({
						name: p.path === "/" ? "/ (home)" : p.path,
						value: p.visitors,
						detail: plural(p.views, "view", "views"),
					}))}
					total={stats.visitors}
				/>
			</Section>
			<p className="mt-8 text-xs text-ink-2">
				A visitor is one browser, so the same person on a phone and a computer
				counts twice.
			</p>
		</>
	);
}

function Section({
	id,
	title,
	note,
	children,
}: {
	id: string;
	title: string;
	note: string;
	children: ReactNode;
}) {
	return (
		<section aria-labelledby={id} className="mt-12 min-w-0">
			<div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
				<h2 id={id} className="label">
					{title}
				</h2>
				<p className="font-mono text-[0.6875rem] text-ink-2">{note}</p>
			</div>
			{children}
		</section>
	);
}

function Figure({
	label,
	value,
	children,
}: {
	label: string;
	value: number;
	children: ReactNode;
}) {
	return (
		<div className="bg-bg p-5">
			<dt className="text-sm text-ink-2">{label}</dt>
			<dd>
				<span className="mt-3 block text-3xl font-semibold tracking-tight">
					<CountUp value={value} format={num} />
				</span>
				{children}
			</dd>
		</div>
	);
}

const Note = ({ children }: { children: ReactNode }) => (
	<p className="mt-2 text-xs text-ink-2">{children}</p>
);

type Row = { name: string; value: number; detail?: string };

/** Visitors per name with their share of all visitors; long lists open on request. */
function Breakdown({ rows, total }: { rows: Row[]; total: number }) {
	const [all, setAll] = useState(false);
	if (rows.length === 0) {
		return (
			<p className="rounded-md border border-line p-5 text-sm text-ink-2">
				No visits in this period.
			</p>
		);
	}
	const shown = all ? rows : rows.slice(0, 8);
	return (
		<div className="rounded-md border border-line">
			<ul className="divide-y divide-line text-sm">
				{shown.map((r) => (
					<li key={r.name} className="px-5 py-3">
						<div className="flex items-baseline gap-3">
							<span className="min-w-0 flex-1 truncate" title={r.name}>
								{r.name}
							</span>
							{r.detail && (
								<span className="text-xs text-ink-2 tabular-nums">
									{r.detail}
								</span>
							)}
							<span className="font-medium tabular-nums">
								{num(r.value)}
								<span className="sr-only"> visitors</span>
							</span>
							<span className="w-10 text-right text-xs text-ink-2 tabular-nums">
								{share(r.value, total)}
							</span>
						</div>
						<Meter value={r.value} total={total} />
					</li>
				))}
			</ul>
			{rows.length > 8 && (
				<button
					type="button"
					onClick={() => setAll((v) => !v)}
					className="min-h-11 w-full border-t border-line px-5 text-left text-sm text-ink-2 hover:text-ink"
				>
					{all ? "Show fewer" : `Show all ${num(rows.length)}`}
				</button>
			)}
		</div>
	);
}

function Meter({ value, total }: { value: number; total: number }) {
	return (
		<div
			aria-hidden="true"
			className="mt-2 h-1 overflow-hidden rounded-full bg-line"
		>
			<div
				className="h-full rounded-full bg-ink-2/60"
				style={{ width: `${total > 0 ? (value / total) * 100 : 0}%` }}
			/>
		</div>
	);
}

function Texting({ texting }: { texting: VisitorStats["texting"] }) {
	const { web, app, bothCustomers, unknownMessages } = texting;
	const total = web.messages + app.messages;
	return (
		<>
			{total === 0 ? (
				<p className="rounded-md border border-line p-5 text-sm text-ink-2">
					No messages recorded in this period.
				</p>
			) : (
				<ul className="divide-y divide-line rounded-md border border-line text-sm">
					{(
						[
							["Website", web],
							["Mobile app", app],
						] as const
					).map(([name, c]) => (
						<li key={name} className="px-5 py-3">
							<div className="flex items-baseline gap-3">
								<span className="flex-1">{name}</span>
								<span className="text-xs text-ink-2 tabular-nums">
									{plural(c.customers, "customer", "customers")}
								</span>
								<span className="font-medium tabular-nums">
									{plural(c.messages, "message", "messages")}
								</span>
								<span className="w-10 text-right text-xs text-ink-2 tabular-nums">
									{share(c.messages, total)}
								</span>
							</div>
							<Meter value={c.messages} total={total} />
						</li>
					))}
				</ul>
			)}
			{bothCustomers > 0 && (
				<p className="mt-3 text-xs text-ink-2">
					{plural(bothCustomers, "customer", "customers")} used both.
				</p>
			)}
			{unknownMessages > 0 && (
				<p className="mt-3 text-xs text-ink-2">
					Not included: {plural(unknownMessages, "message", "messages")} sent
					before this was recorded.
				</p>
			)}
		</>
	);
}

function DailyVisitors({ daily }: { daily: VisitorStats["daily"] }) {
	const last = daily.length - 1;
	if (daily.every((d) => d.visitors === 0)) {
		return (
			<EmptyChart text="No visits recorded yet. Each day’s count shows up here." />
		);
	}
	// About five labels, whatever the period.
	const step = daily.length <= 7 ? 1 : daily.length <= 30 ? 7 : 21;
	const bars: Bar[] = daily.map((d, i) => ({
		key: d.date,
		value: d.visitors,
		highlight: i === last,
		tick:
			i === last
				? "Today"
				: (last - i) % step === 0
					? shortDayFmt.format(dayDate(d.date))
					: undefined,
		tooltip: (
			<>
				<span className="text-ink-2">
					{i === last ? "Today" : dayFmt.format(dayDate(d.date))}
				</span>
				<span className="mt-0.5 block text-ink">
					{plural(d.visitors, "visitor", "visitors")} ·{" "}
					{plural(d.pageViews, "page", "pages")}
				</span>
			</>
		),
	}));
	return (
		<>
			<BarChart
				bars={bars}
				label={`Website visitors per day, last ${daily.length} days. Today: ${daily[last]?.visitors ?? 0}.`}
			/>
			<DataTable
				summary="Show as table"
				head={["Day", "Visitors", "Pages"]}
				rows={[...daily]
					.reverse()
					.map((d) => [
						dayFmt.format(dayDate(d.date)),
						d.visitors,
						d.pageViews,
					])}
			/>
		</>
	);
}

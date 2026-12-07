import {
	downloadCustomersCsv,
	getStats,
	getVisitorStats,
} from "@lqz/chat-core/api/endpoints";
import { type VisitorPeriod, visitorPeriods } from "@lqz/chat-core/api/schemas";
import { DownloadIcon } from "@lqz/chat-ui/icons";
import { type ReactNode, useState } from "react";
import {
	dashboardRows,
	fileDate,
	saveFile,
	toCsv,
	visitorRows,
} from "#/lib/exportCsv";
import { browserTimeZone } from "#/lib/stats";

const csvBlob = (text: string) =>
	new Blob([text], { type: "text/csv;charset=utf-8" });

/** Download data as CSV (docs/api/export-v1.md). Web inbox only. */
export function Export() {
	const tz = browserTimeZone();
	const [days, setDays] = useState<VisitorPeriod>(30);

	return (
		<div className="pane-scroll min-h-0 flex-1 overflow-y-auto">
			<div className="enter mx-auto w-full max-w-3xl px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
				<header className="border-b border-line pb-6">
					<p className="label">Data</p>
					<h1 className="mt-2 font-display text-[clamp(1.75rem,3vw,2.25rem)] leading-tight font-bold tracking-tight">
						Export
					</h1>
					<p className="mt-2 max-w-[60ch] text-sm text-ink-2">
						Download as CSV files that open in Excel or Google Sheets. Times are
						in your time zone ({tz}).
					</p>
				</header>

				<ul className="mt-8 divide-y divide-line rounded-xl border border-line">
					<ExportRow
						title="Dashboard"
						description="Today, this week and this month, waiting chats, the last 30 days, busy hours and each agent this week."
						run={async () => {
							const s = await getStats(tz);
							saveFile(
								csvBlob(toCsv(dashboardRows(s))),
								`dashboard-${fileDate(new Date(), tz)}.csv`,
							);
						}}
					/>
					<ExportRow
						title="Visitors"
						description="Website visitors by day, country, device, browser, system, source and page, and what customers text from."
						extra={
							<fieldset>
								<legend className="sr-only">Period</legend>
								<div className="flex flex-wrap gap-2">
									{visitorPeriods.map((d) => (
										<button
											key={d}
											type="button"
											aria-pressed={d === days}
											onClick={() => setDays(d)}
											className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${
												d === days
													? "border-accent bg-accent text-bg"
													: "border-line text-ink-2 hover:border-accent/50 hover:text-ink"
											}`}
										>
											{d} days
										</button>
									))}
								</div>
							</fieldset>
						}
						run={async () => {
							const v = await getVisitorStats(tz, days);
							saveFile(
								csvBlob(toCsv(visitorRows(v))),
								`visitors-${days}d-${fileDate(new Date(), tz)}.csv`,
							);
						}}
					/>
					<ExportRow
						title="Customers"
						description="Every customer: name, nickname, email, when they joined, first and last message, message counts, notes, scam alerts and when we last reached them."
						note="Holds personal data (emails and notes). Keep it within the team."
						run={async () => {
							const blob = await downloadCustomersCsv(tz);
							saveFile(blob, `customers-${fileDate(new Date(), tz)}.csv`);
						}}
					/>
				</ul>
			</div>
		</div>
	);
}

function ExportRow({
	title,
	description,
	note,
	extra,
	run,
}: {
	title: string;
	description: string;
	note?: string;
	extra?: ReactNode;
	run: () => Promise<void>;
}) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	return (
		<li className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
			<div className="min-w-0 flex-1">
				<h2 className="font-display text-lg font-bold tracking-tight">
					{title}
				</h2>
				<p className="mt-1 max-w-[52ch] text-sm text-ink-2">{description}</p>
				{note && <p className="mt-2 text-sm text-accent">{note}</p>}
				{extra && <div className="mt-4">{extra}</div>}
				{error && (
					<p
						role="alert"
						className="mt-4 rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-sm"
					>
						{error}
					</p>
				)}
			</div>
			<button
				type="button"
				disabled={busy}
				onClick={async () => {
					setBusy(true);
					setError(null);
					try {
						await run();
					} catch (e) {
						setError(
							e instanceof Error && e.message
								? `Couldn’t download: ${e.message}`
								: "Couldn’t download. Try again.",
						);
					} finally {
						setBusy(false);
					}
				}}
				className="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-full bg-accent px-5 text-sm font-semibold text-bg hover:bg-accent/90 disabled:opacity-60"
			>
				<DownloadIcon />
				{busy ? "Preparing…" : "Download CSV"}
			</button>
		</li>
	);
}

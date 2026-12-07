import {
	getOutreachConfig,
	listQuietCustomers,
} from "@lqz/chat-core/api/endpoints";
import {
	type OutreachChannel,
	type OutreachConfig,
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
import { lastMessageLabel, quietSummary } from "@lqz/chat-core/chat/quiet";
import { Avatar } from "@lqz/chat-ui/Avatar";
import { ChatBubbleIcon } from "@lqz/chat-ui/icons";
import {
	useInfiniteQuery,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { inboxKeys } from "#/lib/inboxQueries";
import { useCustomerOnline, useInbox } from "./InboxProvider";
import { OutreachComposer } from "./OutreachComposer";

const dateFmt = new Intl.DateTimeFormat(undefined, {
	day: "numeric",
	month: "short",
	year: "numeric",
});

/** Players who haven't written to us for a while (docs/api/agent-v1.md). */
export function QuietPlayers({
	days,
	onDaysChange,
}: {
	days: QuietDays;
	onDaysChange: (days: QuietDays) => void;
}) {
	const { user } = useInbox();
	const list = useInfiniteQuery({
		queryKey: inboxKeys.quiet(user.id, days),
		queryFn: ({ pageParam, signal }) =>
			listQuietCustomers({ days, cursor: pageParam }, signal),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.nextCursor,
		staleTime: 60_000,
	});
	const rows = list.data?.pages.flatMap((p) => p.customers) ?? [];
	const total = list.data?.pages[0]?.total;
	const now = new Date();
	const qc = useQueryClient();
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
	const check = (c: QuietCustomer): Eligibility =>
		cfg
			? eligibility(c, channel, cfg, now)
			: { ok: false, reason: "not_quiet", until: null };
	const eligibleRows = rows.filter((c) => check(c).ok);
	const max = cfg?.maxRecipients ?? 0;

	const toggle = (c: QuietCustomer) => {
		setSummary(null);
		setPicked((prev) => {
			const next = new Map(prev);
			if (next.has(c.id)) next.delete(c.id);
			else if (next.size < max) next.set(c.id, c);
			return next;
		});
	};
	const changeChannel = (ch: OutreachChannel) => {
		setChannel(ch);
		setSummary(null);
		// Keep only players who can be reached on the new channel.
		setPicked((prev) => {
			if (!cfg) return new Map();
			const next = new Map<string, QuietCustomer>();
			for (const [id, c] of prev)
				if (eligibility(c, ch, cfg, new Date()).ok) next.set(id, c);
			return next;
		});
	};
	const allPicked =
		eligibleRows.length > 0 &&
		eligibleRows.slice(0, max).every((c) => picked.has(c.id));

	return (
		<div className="pane-scroll min-h-0 flex-1 overflow-y-auto">
			<div className="enter mx-auto w-full max-w-3xl px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
				<header className="border-b border-line pb-6">
					<p className="label">Players</p>
					<h1 className="mt-2 font-display text-[clamp(1.75rem,3vw,2.25rem)] leading-tight font-bold tracking-tight">
						Quiet players
					</h1>
					<p className="mt-2 max-w-[60ch] text-sm text-ink-2">
						Players who have written to us before but not since. Only their own
						messages count, not our replies.
					</p>
					<fieldset className="mt-5">
						<legend className="sr-only">No message for at least</legend>
						<div className="flex flex-wrap gap-2">
							{quietDayChoices.map((d) => (
								<button
									key={d}
									type="button"
									aria-pressed={d === days}
									onClick={() => onDaysChange(d)}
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
					{cfg && (
						<OutreachBar
							cfg={cfg}
							channel={channel}
							onChannel={changeChannel}
							canPickAll={eligibleRows.length > 0}
							onWrite={() => setComposing(true)}
							allPicked={allPicked}
							onPickAll={() => {
								setSummary(null);
								setPicked(
									allPicked
										? new Map()
										: new Map(eligibleRows.slice(0, max).map((c) => [c.id, c])),
								);
							}}
						/>
					)}
					{summary && (
						<output className="mt-4 block rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm">
							{summary}
						</output>
					)}
				</header>

				<section aria-label="Quiet players" className="mt-8">
					{list.isPending ? (
						<div aria-busy="true" className="skeleton h-48 rounded-xl" />
					) : list.isError ? (
						<div
							role="alert"
							className="rounded-xl border border-line p-6 text-sm text-ink-2"
						>
							Couldn’t load the players.{" "}
							<button
								type="button"
								onClick={() => void list.refetch()}
								className="min-h-11 text-accent-2 hover:underline"
							>
								Retry
							</button>
						</div>
					) : rows.length === 0 ? (
						<p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-ink-2">
							Everyone who has written to us did so in the last {days} days.
						</p>
					) : (
						<>
							<p aria-live="polite" className="mb-3 text-sm text-ink-2">
								{quietSummary(total ?? rows.length, days)}
							</p>
							<ul className="divide-y divide-line rounded-xl border border-line">
								{rows.map((c) => (
									<QuietRow
										key={c.id}
										customer={c}
										now={now}
										channel={channel}
										eligible={cfg ? check(c) : null}
										picked={picked.has(c.id)}
										full={picked.size >= max}
										onToggle={() => toggle(c)}
									/>
								))}
							</ul>
							{list.hasNextPage && (
								<div className="mt-4 text-center">
									<button
										type="button"
										onClick={() => void list.fetchNextPage()}
										disabled={list.isFetchingNextPage}
										className="min-h-11 rounded-full border border-line px-5 text-sm font-semibold text-ink-2 hover:text-ink disabled:opacity-60"
									>
										{list.isFetchingNextPage ? "Loading…" : "Show more"}
									</button>
								</div>
							)}
						</>
					)}
				</section>
			</div>
			{picked.size > 0 && (
				<div className="sticky bottom-0 border-t border-line-strong bg-surface/95 backdrop-blur">
					<div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-3 px-4 py-3 sm:px-8">
						<p className="flex-1 text-sm" aria-live="polite">
							<strong className="font-semibold">{picked.size}</strong> picked
							{picked.size >= max && ` (the most for one send)`}
						</p>
						<button
							type="button"
							onClick={() => setPicked(new Map())}
							className="inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 text-sm text-ink hover:border-ink-2"
						>
							Clear
						</button>
						<button
							type="button"
							onClick={() => setComposing(true)}
							className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-semibold text-bg hover:bg-accent/90"
						>
							{channel === "email" ? "Write email" : "Write message"}
						</button>
					</div>
				</div>
			)}
			{cfg && (
				<OutreachComposer
					uid={user.id}
					open={composing}
					channel={channel}
					recipients={[...picked.values()]}
					onCancel={() => setComposing(false)}
					onSent={(results) => {
						setComposing(false);
						setPicked(new Map());
						setSummary(resultSummary(results, channel));
						void qc.invalidateQueries({
							queryKey: inboxKeys.quietAll(user.id),
						});
					}}
				/>
			)}
		</div>
	);
}

/** Channel choice and the rules, above the list. */
function OutreachBar({
	cfg,
	channel,
	onChannel,
	canPickAll,
	allPicked,
	onPickAll,
	onWrite,
}: {
	cfg: OutreachConfig;
	channel: OutreachChannel;
	onChannel: (c: OutreachChannel) => void;
	onWrite: () => void;
	canPickAll: boolean;
	allPicked: boolean;
	onPickAll: () => void;
}) {
	return (
		<div className="mt-6 rounded-xl border border-line p-4">
			<div className="flex flex-wrap items-center gap-3">
				<fieldset className="flex flex-wrap items-center gap-2">
					<legend className="float-left mr-1 text-sm font-semibold">
						Reach out by
					</legend>
					{(["chat", "email"] as const).map((ch) => {
						const off = ch === "email" && !cfg.email;
						return (
							<button
								key={ch}
								type="button"
								aria-pressed={channel === ch}
								disabled={off}
								onClick={() => onChannel(ch)}
								className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
									channel === ch
										? "border-accent-2 bg-accent-2/15 text-ink"
										: "border-line text-ink-2 hover:border-accent-2/50 hover:text-ink"
								}`}
							>
								{ch === "chat" ? "Chat message" : "Email"}
							</button>
						);
					})}
				</fieldset>
				<button
					type="button"
					onClick={onWrite}
					className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-semibold text-bg hover:bg-accent/90"
				>
					{channel === "email" ? "Write email" : "Write message"}
				</button>
				{canPickAll && (
					<button
						type="button"
						onClick={onPickAll}
						className="ml-auto min-h-11 text-sm font-semibold text-accent-2 hover:underline"
					>
						{allPicked ? "Unpick all" : "Pick all who can be reached"}
					</button>
				)}
			</div>
			<p className="mt-2 text-xs leading-relaxed text-ink-2">
				Write your text, then tick the players below. Only players quiet for{" "}
				{cfg.minQuietDays} days or more can be picked, and each one at most once
				every {cfg.cooldownDays} days per channel.
				{!cfg.email && " Email isn’t set up on the server yet."}
			</p>
		</div>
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
}: {
	customer: QuietCustomer;
	now: Date;
	channel: OutreachChannel;
	eligible: Eligibility | null;
	picked: boolean;
	full: boolean;
	onToggle: () => void;
}) {
	const online = useCustomerOnline(c.id);
	const blocked = eligible && !eligible.ok ? eligible : null;
	return (
		<li className="flex items-center gap-3 px-4 py-3">
			{eligible && (
				<input
					type="checkbox"
					checked={picked}
					disabled={blocked !== null || (full && !picked)}
					onChange={onToggle}
					aria-label={`Pick ${c.name}`}
					className="size-5 shrink-0 accent-[var(--color-accent)] disabled:opacity-30"
				/>
			)}
			<Avatar
				name={c.name}
				src={c.avatarUrl}
				online={online}
				className="size-10"
			/>
			<div className="min-w-0 flex-1">
				<p className="truncate font-semibold">{c.name}</p>
				<p className="truncate text-xs text-ink-2">{c.email}</p>
				<p className="mt-0.5 text-xs text-ink-2">
					{lastMessageLabel(c.lastMessageAt, now)} ·{" "}
					<time dateTime={c.lastMessageAt}>
						{dateFmt.format(new Date(c.lastMessageAt))}
					</time>
				</p>
				{blocked && (
					<p className="mt-0.5 text-xs text-ink-2/80">
						{ineligibleLabel(blocked, c, channel, now)}
					</p>
				)}
			</div>
			<Link
				to="/c/$conversationId"
				params={{ conversationId: c.conversationId }}
				search={{ view: "all" }}
				aria-label={`Open chat with ${c.name}`}
				className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-line px-3.5 text-sm font-semibold text-accent-2 hover:border-accent-2/60"
			>
				<ChatBubbleIcon className="size-4" />
				<span className="hidden sm:inline">Open chat</span>
			</Link>
		</li>
	);
}

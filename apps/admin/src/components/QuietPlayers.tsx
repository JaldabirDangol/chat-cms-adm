import { listQuietCustomers } from "@lqz/chat-core/api/endpoints";
import {
	type QuietCustomer,
	type QuietDays,
	quietDayChoices,
} from "@lqz/chat-core/api/schemas";
import { lastMessageLabel, quietSummary } from "@lqz/chat-core/chat/quiet";
import { Avatar } from "@lqz/chat-ui/Avatar";
import { ChatBubbleIcon } from "@lqz/chat-ui/icons";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { inboxKeys } from "#/lib/inboxQueries";
import { useCustomerOnline, useInbox } from "./InboxProvider";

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
									<QuietRow key={c.id} customer={c} now={now} />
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
		</div>
	);
}

function QuietRow({
	customer: c,
	now,
}: {
	customer: QuietCustomer;
	now: Date;
}) {
	const online = useCustomerOnline(c.id);
	return (
		<li className="flex items-center gap-3 px-4 py-3">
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

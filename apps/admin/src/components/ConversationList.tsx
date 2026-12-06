import type {
	Conversation,
	InboxCounts,
	InboxView,
} from "@lqz/chat-core/api/schemas";
import { previewPrefix, relativeTime } from "@lqz/chat-core/chat/inbox";
import { messageSummary, previewText } from "@lqz/chat-core/chat/unread";
import { Avatar } from "@lqz/chat-ui/Avatar";
import { SearchIcon, XIcon } from "@lqz/chat-ui/icons";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { visibleInView } from "#/lib/inboxCache";
import { ListSkeleton } from "./AuthScreens";
import { useCustomerOnline, useInbox } from "./InboxProvider";
import { ScamBadge } from "./ScamAlert";

const TABS: { view: InboxView; label: string }[] = [
	{ view: "all", label: "All" },
	{ view: "unread", label: "Unread" },
	{ view: "unassigned", label: "Unassigned" },
	{ view: "mine", label: "Mine" },
];

type ListState = {
	conversations: Conversation[];
	isPending: boolean;
	isError: boolean;
	isRefetching: boolean;
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	nextPageError: boolean;
	fetchNextPage: () => void;
	refetch: () => void;
};

/** Re-render every 30 s so relative times stay honest. */
function useNow(ms = 30_000) {
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		const t = setInterval(() => setNow(new Date()), ms);
		return () => clearInterval(t);
	}, [ms]);
	return now;
}

export function ConversationList({
	view,
	query,
	onQueryChange,
	counts,
	list,
	selectedId,
	header,
	banner,
}: {
	view: InboxView;
	query: string;
	onQueryChange: (q: string) => void;
	counts: InboxCounts | undefined;
	list: ListState;
	selectedId: string | null;
	header: ReactNode;
	banner: ReactNode;
}) {
	const { user, typing } = useInbox();
	const now = useNow();
	const [draft, setDraft] = useState(query);
	const sentinel = useRef<HTMLLIElement>(null);
	const scroller = useRef<HTMLDivElement>(null);

	// Debounced search.
	useEffect(() => {
		if (draft === query) return;
		const t = setTimeout(() => onQueryChange(draft), 250);
		return () => clearTimeout(t);
	}, [draft, query, onQueryChange]);

	// Infinite scroll.
	const { hasNextPage, isFetchingNextPage, fetchNextPage, nextPageError } =
		list;
	useEffect(() => {
		const el = sentinel.current;
		if (!el || !hasNextPage || nextPageError) return;
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting) && !isFetchingNextPage) {
					fetchNextPage();
				}
			},
			{ root: scroller.current, rootMargin: "0px 0px 240px 0px" },
		);
		io.observe(el);
		return () => io.disconnect();
	}, [hasNextPage, isFetchingNextPage, fetchNextPage, nextPageError]);

	// Keep the selected row visible during j/k.
	useEffect(() => {
		if (!selectedId) return;
		scroller.current
			?.querySelector(`[data-id="${CSS.escape(selectedId)}"]`)
			?.scrollIntoView({ block: "nearest" });
	}, [selectedId]);

	const count = (v: InboxView) => (counts ? counts[v] : null);
	const rows = list.conversations.filter((c) =>
		visibleInView(c, view, selectedId),
	);

	return (
		<>
			{header}
			<div className="space-y-3 border-b border-line px-3 pt-1 pb-3 sm:px-4">
				<div className="relative">
					<label htmlFor="inbox-search" className="sr-only">
						Search customers by name or email
					</label>
					<SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-2" />
					<input
						id="inbox-search"
						type="search"
						value={draft}
						maxLength={200}
						onChange={(e) => setDraft(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Escape" && draft) {
								e.preventDefault();
								setDraft("");
								onQueryChange("");
							}
						}}
						placeholder="Search name or email"
						autoComplete="off"
						className="block min-h-10 w-full rounded-md border border-line-strong bg-surface pr-9 pl-9 text-base text-ink placeholder:text-ink-2/70 transition-colors focus:border-accent-2 focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
					/>
					{draft && (
						<button
							type="button"
							aria-label="Clear search"
							onClick={() => {
								setDraft("");
								onQueryChange("");
							}}
							className="absolute top-1/2 right-1 grid size-8 -translate-y-1/2 place-items-center rounded text-ink-2 hover:text-ink"
						>
							<XIcon className="size-4" />
						</button>
					)}
				</div>
				<nav aria-label="Views">
					<ul className="flex flex-wrap gap-x-0.5">
						{TABS.map((t) => {
							const active = t.view === view;
							const n = count(t.view);
							return (
								<li key={t.view} className="shrink-0">
									<Link
										to="."
										search={(prev) => ({ ...prev, view: t.view })}
										aria-current={active ? "page" : undefined}
										className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-[0.8125rem] whitespace-nowrap transition-colors ${active ? "font-semibold text-accent" : "text-ink-2 hover:text-ink"}`}
									>
										{t.label}
										{n !== null && (
											<span
												className={`tabular-nums text-[0.6875rem] ${active ? "text-accent" : "text-ink-2/80"}`}
											>
												{n}
											</span>
										)}
									</Link>
								</li>
							);
						})}
					</ul>
				</nav>
			</div>
			{banner}
			<div
				ref={scroller}
				className="pane-scroll min-h-0 flex-1 overflow-y-auto"
				aria-busy={list.isPending || undefined}
			>
				{list.isPending ? (
					<ListSkeleton />
				) : list.isError && list.conversations.length === 0 ? (
					<ListMessage
						tone="error"
						title="Couldn’t load conversations"
						text="The chat service didn’t answer. Check that the API is running."
						action={{
							label: "Try again",
							onClick: list.refetch,
							busy: list.isRefetching,
						}}
					/>
				) : rows.length === 0 ? (
					<EmptyList view={view} query={query} />
				) : (
					<ul
						aria-label="Conversations"
						className="stagger divide-y divide-line"
					>
						{rows.map((c) => (
							<Row
								key={c.id}
								c={c}
								myId={user.id}
								view={view}
								now={now}
								selected={c.id === selectedId}
								typing={typing
									.inConversation(c.id, user.id)
									.some((t) => t.role === "customer")}
							/>
						))}
						<li ref={sentinel} className="px-4 py-4 text-center">
							{list.isFetchingNextPage ? (
								<span className="label">Loading more…</span>
							) : list.nextPageError ? (
								<button
									type="button"
									onClick={list.fetchNextPage}
									className="label min-h-11 hover:text-ink"
								>
									Couldn’t load more — retry
								</button>
							) : !list.hasNextPage && list.conversations.length > 8 ? (
								<span className="label text-ink-2/60">End of list</span>
							) : null}
						</li>
					</ul>
				)}
			</div>
		</>
	);
}

function Row({
	c,
	myId,
	view,
	now,
	selected,
	typing,
}: {
	c: Conversation;
	myId: string;
	view: InboxView;
	now: Date;
	selected: boolean;
	typing: boolean;
}) {
	const unread = c.unreadCount > 0;
	const online = useCustomerOnline(c.customer.id);
	const last = c.lastMessage;
	const preview = last
		? `${previewPrefix(last, myId)}${previewText(messageSummary(last), 90)}`
		: "No messages yet";
	return (
		<li data-id={c.id}>
			<Link
				to="/c/$conversationId"
				params={{ conversationId: c.id }}
				search={{ view }}
				aria-current={selected ? "page" : undefined}
				className={`relative mx-1.5 flex gap-3 rounded-xl px-3 py-3 transition-colors sm:px-3.5 ${selected ? "select-tab bg-surface ring-1 ring-accent/30 ring-inset" : "hover:bg-bg-2"}`}
			>
				<Avatar
					name={c.customer.name}
					src={c.customer.avatarUrl}
					className="size-10"
					online={online || undefined}
				/>
				<div className="min-w-0 flex-1">
					<div className="flex items-baseline gap-2">
						<p
							className={`min-w-0 flex-1 truncate text-[0.9375rem] ${unread ? "font-semibold" : ""} ${c.customer.scamAlert ? "text-error" : "text-ink"}`}
						>
							{c.customer.nickname ?? c.customer.name}
							{c.customer.nickname && (
								<span className="font-normal text-ink-2">
									{" "}
									· {c.customer.name}
								</span>
							)}
							{c.customer.scamAlert && <ScamBadge />}
							{online && <span className="sr-only"> (online)</span>}
						</p>
						<time
							dateTime={c.lastMessageAt ?? undefined}
							className={`shrink-0 tabular-nums text-[0.6875rem] ${unread ? "text-accent" : "text-ink-2"}`}
						>
							{relativeTime(c.lastMessageAt, now)}
						</time>
					</div>
					<div className="mt-0.5 flex items-center gap-2">
						<p
							className={`min-w-0 flex-1 truncate text-[0.8125rem] ${typing ? "text-accent-2" : unread ? "text-ink" : "text-ink-2"}`}
						>
							{typing ? "typing…" : preview}
						</p>
						{unread && (
							<span
								key={c.unreadCount}
								className="badge-pop grid h-4.5 min-w-4.5 shrink-0 place-items-center rounded-full bg-queen px-1 tabular-nums text-[0.625rem] font-bold text-white"
							>
								<span className="sr-only">Unread: </span>
								{c.unreadCount > 99 ? "99+" : c.unreadCount}
							</span>
						)}
						{c.assignedAgent ? (
							<span title={`Assigned to ${c.assignedAgent.name}`}>
								<Avatar
									name={c.assignedAgent.name}
									src={c.assignedAgent.avatarUrl}
									className="size-5 text-[0.5rem]"
								/>
								<span className="sr-only">
									Assigned to{" "}
									{c.assignedAgent.id === myId ? "you" : c.assignedAgent.name}
								</span>
							</span>
						) : null}
					</div>
				</div>
			</Link>
		</li>
	);
}

function EmptyList({ view, query }: { view: InboxView; query: string }) {
	if (query.trim()) {
		return (
			<ListMessage
				title="No matches"
				text={`No ${view === "unread" ? "unread " : ""}conversation matches “${query.trim()}”. Search looks at customer names and emails.`}
			/>
		);
	}
	const copy: Record<InboxView, { title: string; text: string }> = {
		all: {
			title: "No conversations yet",
			text: "When a customer sends a message from the website chat, it appears here instantly.",
		},
		unassigned: {
			title: "Nothing unassigned",
			text: "Every conversation has an owner. New ones land here until someone replies or takes them.",
		},
		mine: {
			title: "Nothing assigned to you",
			text: "Conversations you reply to or take with “Assign to me” show up here.",
		},
		unread: {
			title: "All caught up",
			text: "Conversations with customer messages nobody on the team has read yet show up here.",
		},
	};
	return <ListMessage {...copy[view]} />;
}

function ListMessage({
	title,
	text,
	tone = "neutral",
	action,
}: {
	title: string;
	text: string;
	tone?: "neutral" | "error";
	action?: { label: string; onClick: () => void; busy?: boolean };
}) {
	return (
		<div className="px-5 py-12" role={tone === "error" ? "alert" : undefined}>
			<p className="label flex items-center gap-2">
				<span
					className={`size-1.5 rounded-full ${tone === "error" ? "bg-error" : "bg-ink-2"}`}
				/>
				{tone === "error" ? "Error" : "Empty"}
			</p>
			<p className="mt-3 font-display text-lg font-bold tracking-tight">
				{title}
			</p>
			<p className="mt-1.5 text-sm leading-relaxed text-ink-2">{text}</p>
			{action && (
				<button
					type="button"
					onClick={action.onClick}
					disabled={action.busy}
					className="mt-5 inline-flex min-h-11 items-center rounded-md border border-line-strong px-4 text-sm text-ink transition-colors hover:border-ink-2 disabled:opacity-60"
				>
					{action.busy ? "Trying again…" : action.label}
				</button>
			)}
		</div>
	);
}

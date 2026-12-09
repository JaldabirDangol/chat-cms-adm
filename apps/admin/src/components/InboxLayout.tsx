import type { InboxCounts, InboxView } from "@lqz/chat-core/api/schemas";
import { flattenPages } from "@lqz/chat-core/chat/inbox";
import { BrandBadge } from "@lqz/chat-ui/BrandBadge";
import { ChartIcon, ImageIcon, InboxIcon } from "@lqz/chat-ui/icons";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
	Link,
	Outlet,
	useMatch,
	useNavigate,
	useParams,
	useSearch,
} from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { setOpenConversation, visibleInView } from "#/lib/inboxCache";
import { cashoutsQuery, countsQuery, listQuery } from "#/lib/inboxQueries";
import { adjacentId, shortcutFor } from "#/lib/shortcuts";
import { AccountMenu } from "./AccountMenu";
import { ConversationList } from "./ConversationList";
import { useInbox } from "./InboxProvider";
import { Rail } from "./Rail";

/**
 * Business Suite layout. /dashboard: rail · dashboard (full width).
 * Inbox: ≥1280: rail · list · thread · customer panel.
 * 768–1279: rail · list · thread (panel as drawer). <768: list, or the
 * thread full-screen when one is open.
 */
export function InboxLayout({
	onSignOut,
	signingOut,
}: {
	onSignOut: () => void;
	signingOut: boolean;
}) {
	const { user } = useInbox();
	const counts = useQuery(countsQuery(user.id));
	const onDashboard = useMatch({
		from: "/_inbox/dashboard",
		shouldThrow: false,
	});
	const onGallery = useMatch({ from: "/_inbox/gallery", shouldThrow: false });
	const onLive = useMatch({ from: "/_inbox/live", shouldThrow: false });
	const onCashout = useMatch({ from: "/_inbox/cashout", shouldThrow: false });
	const onQuiet = useMatch({ from: "/_inbox/quiet", shouldThrow: false });
	const onSettings = useMatch({
		from: "/_inbox/settings",
		shouldThrow: false,
	});
	const onExport = useMatch({ from: "/_inbox/export", shouldThrow: false });
	const onDownload = useMatch({
		from: "/_inbox/download",
		shouldThrow: false,
	});
	const page = onDashboard
		? "dashboard"
		: onCashout
			? "cashout"
			: onQuiet
			? "quiet"
			: onGallery
				? "gallery"
				: onLive
					? "live"
					: onSettings
							? "settings"
							: onExport
								? "export"
								: onDownload
									? "download"
									: null;
	const unread = counts.data?.unread ?? 0;
	const pendingCashouts = useQuery(cashoutsQuery(user.id, "pending")).data?.pendingCount ?? 0;
	const mobileLink =
		"relative grid size-11 place-items-center rounded-md text-ink-2 hover:bg-surface hover:text-ink";

	return (
		<div className="flex h-dvh w-full overflow-hidden">
			<Rail
				section={page ?? "inbox"}
				unread={unread}
				cashouts={pendingCashouts}
				onSignOut={onSignOut}
				signingOut={signingOut}
			/>
			{page ? (
				<main className="flex min-h-0 min-w-0 flex-1 flex-col">
					<header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3 md:hidden">
						<span className="grid size-9 place-items-center overflow-hidden rounded-full ring-1 ring-accent/35 ring-offset-2 ring-offset-bg">
							<BrandBadge className="size-full" />
						</span>
						<p className="flex-1 font-display text-lg font-semibold tracking-tight">
							{page === "dashboard"
								? "Dashboard"
								: page === "cashout"
									? "Cashout"
									: page === "quiet"
									? "Quiet players"
									: page === "gallery"
										? "Gallery"
										: page === "live"
											? "Live"
											: page === "export"
													? "Export"
													: page === "download"
														? "Download"
														: "Settings"}
						</p>
						{page !== "dashboard" && (
							<Link
								to="/dashboard"
								search={(prev) => ({ view: prev.view ?? "all" })}
								aria-label="Dashboard"
								className={mobileLink}
							>
								<ChartIcon />
							</Link>
						)}
						{page !== "gallery" && (
							<Link
								to="/gallery"
								search={(prev) => ({ view: prev.view ?? "all" })}
								aria-label="Gallery"
								className={mobileLink}
							>
								<ImageIcon />
							</Link>
						)}
						<Link
							to="/"
							search={(prev) => ({ view: prev.view ?? "all" })}
							aria-label={unread > 0 ? `Inbox, ${unread} unread` : "Inbox"}
							className={mobileLink}
						>
							<InboxIcon />
							{unread > 0 && (
								<span
									aria-hidden="true"
									className="badge-pop absolute top-1 right-1 size-2 rounded-full bg-accent"
								/>
							)}
						</Link>
						<AccountMenu
							onSignOut={onSignOut}
							signingOut={signingOut}
							placement="header"
						/>
					</header>
					<Outlet />
				</main>
			) : (
				<InboxPanes
					counts={counts.data}
					onSignOut={onSignOut}
					signingOut={signingOut}
				/>
			)}
		</div>
	);
}

/** Conversation list + thread (the Outlet). */
function InboxPanes({
	counts,
	onSignOut,
	signingOut,
}: {
	counts: InboxCounts | undefined;
	onSignOut: () => void;
	signingOut: boolean;
}) {
	const { user, realtime } = useInbox();
	const search = useSearch({ from: "/_inbox" });
	const view: InboxView = search.view;
	const params = useParams({ strict: false });
	const selectedId = params.conversationId ?? null;
	const navigate = useNavigate();
	const [q, setQ] = useState("");

	const list = useInfiniteQuery(listQuery(user.id, view, q));
	const conversations = useMemo(() => flattenPages(list.data), [list.data]);
	const ids = useMemo(
		() =>
			conversations
				.filter((c) => visibleInView(c, view, selectedId))
				.map((c) => c.id),
		[conversations, view, selectedId],
	);
	useEffect(() => {
		setOpenConversation(selectedId);
		return () => setOpenConversation(null);
	}, [selectedId]);

	// j / k / Esc. (Enter and a live in the open conversation.)
	const nav = useRef({ ids, selectedId, view });
	nav.current = { ids, selectedId, view };
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const action = shortcutFor(e);
			if (action === "next" || action === "prev") {
				const { ids, selectedId, view } = nav.current;
				const next = adjacentId(ids, selectedId, action === "next" ? 1 : -1);
				if (!next) return;
				e.preventDefault();
				void navigate({
					to: "/c/$conversationId",
					params: { conversationId: next },
					search: { view },
				});
			} else if (action === "back" && nav.current.selectedId) {
				// Back to the list — only meaningful where the list is hidden.
				if (window.matchMedia("(min-width: 768px)").matches) return;
				e.preventDefault();
				void navigate({ to: "/", search: { view: nav.current.view } });
			}
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [navigate]);

	const onQueryChange = useCallback((value: string) => setQ(value), []);

	const banner =
		realtime.state !== "online" && realtime.hasConnected ? (
			<output
				className={`slide-down flex items-center gap-2 border-b border-line px-4 py-2 tabular-nums text-[0.6875rem] ${realtime.state === "offline" ? "bg-error/10 text-error" : "bg-warning/10 text-warning"}`}
			>
				<span className="size-1.5 rounded-full bg-current" />
				{realtime.state === "offline"
					? "Offline — changes will sync when you’re back"
					: "Reconnecting — catching up on missed messages"}
			</output>
		) : null;

	return (
		<>
			<section
				aria-label="Conversations"
				className={`min-h-0 w-full shrink-0 flex-col border-r border-line md:flex md:w-[300px] lg:w-[340px] ${selectedId ? "hidden" : "flex"}`}
			>
				<ConversationList
					view={view}
					query={q}
					onQueryChange={onQueryChange}
					counts={counts}
					selectedId={selectedId}
					banner={banner}
					header={
						<header className="flex h-16 shrink-0 items-center gap-3 px-3 sm:px-4">
							<span className="grid size-9 place-items-center overflow-hidden rounded-full ring-1 ring-accent/35 ring-offset-2 ring-offset-bg md:hidden">
								<BrandBadge className="size-full" />
							</span>
							<h1 className="flex-1 font-display text-lg font-semibold tracking-tight">
								Inbox
								{(counts?.unread ?? 0) > 0 && (
									<span className="ml-2 tabular-nums text-xs font-normal text-accent">
										{counts?.unread} unread
									</span>
								)}
							</h1>
							<Link
								to="/dashboard"
								search={{ view }}
								aria-label="Dashboard"
								className="grid size-11 place-items-center rounded-md text-ink-2 hover:bg-surface hover:text-ink md:hidden"
							>
								<ChartIcon />
							</Link>
							<Link
								to="/gallery"
								search={{ view }}
								aria-label="Gallery"
								className="grid size-11 place-items-center rounded-md text-ink-2 hover:bg-surface hover:text-ink md:hidden"
							>
								<ImageIcon />
							</Link>
							<div className="md:hidden">
								<AccountMenu
									onSignOut={onSignOut}
									signingOut={signingOut}
									placement="header"
								/>
							</div>
						</header>
					}
					list={{
						conversations,
						isPending: list.isPending,
						isError: list.isError,
						isRefetching: list.isRefetching,
						hasNextPage: list.hasNextPage,
						isFetchingNextPage: list.isFetchingNextPage,
						nextPageError: list.isFetchNextPageError,
						fetchNextPage: () => void list.fetchNextPage(),
						refetch: () => void list.refetch(),
					}}
				/>
			</section>
			<main
				className={`min-h-0 min-w-0 flex-1 md:flex ${selectedId ? "flex" : "hidden"}`}
			>
				<Outlet />
			</main>
		</>
	);
}

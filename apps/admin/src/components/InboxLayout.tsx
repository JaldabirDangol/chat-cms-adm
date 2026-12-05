import type { InboxView } from "@lqz/chat-core/api/schemas";
import { flattenPages } from "@lqz/chat-core/chat/inbox";
import { LogoMark } from "@lqz/chat-ui/icons";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
	Outlet,
	useNavigate,
	useParams,
	useSearch,
} from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { countsQuery, listQuery } from "#/lib/inboxQueries";
import { adjacentId, shortcutFor } from "#/lib/shortcuts";
import { AccountMenu } from "./AccountMenu";
import { ConversationList } from "./ConversationList";
import { useInbox } from "./InboxProvider";
import { Rail } from "./Rail";

/**
 * Business Suite layout. ≥1280: rail · list · thread · customer panel.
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
	const { user, realtime } = useInbox();
	const search = useSearch({ from: "/_inbox" });
	const view: InboxView = search.view;
	const params = useParams({ strict: false });
	const selectedId = params.conversationId ?? null;
	const navigate = useNavigate();
	const [q, setQ] = useState("");

	const counts = useQuery(countsQuery(user.id));
	const list = useInfiniteQuery(listQuery(user.id, view, q));
	const conversations = useMemo(() => flattenPages(list.data), [list.data]);
	const ids = useMemo(() => conversations.map((c) => c.id), [conversations]);

	// j / k / Esc. (Enter, e and a live in the open conversation.)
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
				className={`flex items-center gap-2 border-b border-line px-4 py-2 font-mono text-[0.6875rem] ${realtime.state === "offline" ? "bg-error/10 text-error" : "bg-warning/10 text-warning"}`}
			>
				<span className="size-1.5 rounded-full bg-current" />
				{realtime.state === "offline"
					? "Offline — changes will sync when you’re back"
					: "Reconnecting — catching up on missed messages"}
			</output>
		) : null;

	return (
		<div className="flex h-dvh w-full overflow-hidden">
			<Rail
				unread={counts.data?.unread ?? 0}
				onSignOut={onSignOut}
				signingOut={signingOut}
			/>
			<section
				aria-label="Conversations"
				className={`min-h-0 w-full shrink-0 flex-col border-r border-line md:flex md:w-[300px] lg:w-[340px] ${selectedId ? "hidden" : "flex"}`}
			>
				<ConversationList
					view={view}
					query={q}
					onQueryChange={onQueryChange}
					counts={counts.data}
					selectedId={selectedId}
					banner={banner}
					header={
						<header className="flex h-16 shrink-0 items-center gap-3 px-3 sm:px-4">
							<span className="grid size-9 place-items-center rounded-[6px] border border-line bg-surface text-accent md:hidden">
								<LogoMark className="size-5" />
							</span>
							<h1 className="flex-1 font-display text-lg font-semibold tracking-tight">
								Inbox
								{(counts.data?.unread ?? 0) > 0 && (
									<span className="ml-2 font-mono text-xs font-normal text-accent">
										{counts.data?.unread} unread
									</span>
								)}
							</h1>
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
		</div>
	);
}

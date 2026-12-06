import { getGallery, listGalleryPhotos } from "@lqz/chat-core/api/endpoints";
import type { GalleryLink, GalleryPhoto } from "@lqz/chat-core/api/schemas";
import {
	ChevronLeftIcon,
	ChevronRightIcon,
	ExternalIcon,
	ImageIcon,
	XIcon,
} from "@lqz/chat-ui/icons";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { ChatGate } from "#/components/chat/ChatGate";
import { ChatShell } from "#/components/chat/ChatShell";
import { EmptyState } from "#/components/ui";
import { pageTitle, useSite } from "#/lib/cms/useSite";

const searchSchema = z.object({
	category: z.string().max(64).optional().catch(undefined),
	auth_error: z.coerce.string().optional().catch(undefined),
});

export const Route = createFileRoute("/chat_/gallery")({
	validateSearch: searchSchema,
	head: ({ matches }) => ({
		meta: [
			{ title: pageTitle("Gallery", matches) },
			// Needs a signed-in customer: nothing for search engines here.
			{ name: "robots", content: "noindex" },
		],
	}),
	component: GalleryPage,
});

const galleryKeys = {
	categories: ["gallery", "categories"] as const,
	photos: (category: string | null) => ["gallery", "photos", category] as const,
};

/**
 * Photos the team publishes, by category (docs/api/gallery-v1.md). Part of
 * the chat area: same rail, signed-in customers only.
 */
function GalleryPage() {
	const { auth_error } = Route.useSearch();
	return (
		<ChatShell>
			<ChatGate redirect="/chat/gallery" authError={auth_error === "1"}>
				{() => <Gallery />}
			</ChatGate>
		</ChatShell>
	);
}

function Gallery() {
	const site = useSite();
	const { category } = Route.useSearch();
	const categories = useQuery({
		queryKey: galleryKeys.categories,
		queryFn: ({ signal }) => getGallery(signal),
		staleTime: 60_000,
	});
	const list = categories.data ?? [];
	// An unknown category in the URL falls back to "All".
	const active = list.find((c) => c.id === category) ?? null;
	const total = list.reduce((n, c) => n + c.photoCount, 0);

	return (
		<>
			<header className="flex h-16 shrink-0 items-center gap-2 border-b border-line pr-3 pl-1 sm:gap-3 sm:pr-4 sm:pl-4">
				<Link
					to="/chat"
					aria-label="Back to the chat"
					className="grid size-11 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-surface hover:text-ink md:hidden"
				>
					<ChevronLeftIcon />
				</Link>
				<span className="grid size-9 shrink-0 place-items-center rounded-full border border-accent/35 bg-surface text-accent">
					<ImageIcon className="size-5" />
				</span>
				<div className="min-w-0">
					<h1 className="truncate font-display text-[0.95rem] font-semibold tracking-tight">
						{site.gallery.heading}
					</h1>
					<p className="truncate tabular-nums text-[0.6875rem] text-ink-2">
						{site.gallery.lead}
					</p>
				</div>
			</header>
			<div className="pane-scroll min-h-0 flex-1 overflow-y-auto">
				<div className="enter mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
					{categories.isPending ? (
						<GridSkeleton />
					) : categories.isError ? (
						<LoadError onRetry={() => void categories.refetch()} />
					) : total === 0 ? (
						<EmptyState title="No photos yet" text={site.gallery.empty} />
					) : (
						<>
							<nav
								aria-label="Categories"
								className="-mx-1 overflow-x-auto pb-1"
							>
								<ul className="flex min-w-max gap-2 px-1">
									<li>
										<Tab
											to={undefined}
											active={!active}
											label="All"
											count={total}
										/>
									</li>
									{list
										.filter((c) => c.photoCount > 0)
										.map((c) => (
											<li key={c.id}>
												<Tab
													to={c.id}
													active={active?.id === c.id}
													label={c.name}
													count={c.photoCount}
												/>
											</li>
										))}
								</ul>
							</nav>
							<Photos
								key={active?.id ?? "all"}
								categoryId={active?.id ?? null}
								names={new Map(list.map((c) => [c.id, c.name]))}
							/>
						</>
					)}
				</div>
			</div>
		</>
	);
}

function Tab({
	to,
	active,
	label,
	count,
}: {
	to: string | undefined;
	active: boolean;
	label: string;
	count: number;
}) {
	return (
		<Link
			to="/chat/gallery"
			search={{ category: to }}
			aria-current={active ? "page" : undefined}
			className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors ${active ? "border-accent bg-accent text-bg" : "border-line-strong text-ink hover:border-ink-2"}`}
		>
			{label}
			<span
				className={`tabular-nums text-[0.6875rem] ${active ? "text-bg/70" : "text-ink-2"}`}
			>
				{count}
			</span>
		</Link>
	);
}

function Photos({
	categoryId,
	names,
}: {
	categoryId: string | null;
	names: Map<string, string>;
}) {
	const site = useSite();
	const photos = useInfiniteQuery({
		queryKey: galleryKeys.photos(categoryId),
		queryFn: ({ pageParam, signal }) =>
			listGalleryPhotos({ categoryId, cursor: pageParam, limit: 30 }, signal),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.nextCursor,
		staleTime: 60_000,
	});
	const items = useMemo(
		() => photos.data?.pages.flatMap((p) => p.photos) ?? [],
		[photos.data],
	);
	const [open, setOpen] = useState<number | null>(null);

	if (photos.isPending) return <GridSkeleton />;
	if (photos.isError)
		return <LoadError onRetry={() => void photos.refetch()} />;
	if (items.length === 0) {
		return (
			<div className="mt-6">
				<EmptyState title="No photos here yet" text={site.gallery.empty} />
			</div>
		);
	}

	return (
		<>
			<ul className="stagger mt-6 columns-2 gap-3 sm:columns-3 lg:columns-4">
				{items.map((p, i) => (
					<li
						key={p.id}
						className="mb-3 break-inside-avoid overflow-hidden rounded-md border border-line bg-bg-2"
					>
						<button
							type="button"
							onClick={() => setOpen(i)}
							aria-label={`Open ${names.get(p.categoryId) ?? "photo"} ${i + 1} of ${items.length}${p.caption ? `: ${p.caption}` : ""}`}
							className="group block w-full overflow-hidden text-left"
						>
							<img
								src={p.url}
								alt=""
								width={p.width ?? undefined}
								height={p.height ?? undefined}
								loading="lazy"
								decoding="async"
								className="h-auto w-full transition-transform duration-500 group-hover:scale-[1.03]"
							/>
							{p.caption && (
								<span
									aria-hidden="true"
									className="relative block border-t border-line bg-bg-2 px-3 py-2.5 text-[0.8125rem] leading-relaxed whitespace-pre-line text-ink line-clamp-4 [overflow-wrap:anywhere]"
								>
									{p.caption}
								</span>
							)}
						</button>
						{p.link && (
							<PhotoLink
								link={p.link}
								className="border-t border-line px-3 py-2.5"
							/>
						)}
					</li>
				))}
			</ul>
			{photos.hasNextPage && (
				<button
					type="button"
					onClick={() => void photos.fetchNextPage()}
					disabled={photos.isFetchingNextPage}
					className="mx-auto mt-8 flex min-h-11 items-center rounded-md border border-line-strong px-5 text-sm text-ink hover:border-ink-2 disabled:opacity-60"
				>
					{photos.isFetchingNextPage ? "Loading…" : "Show more"}
				</button>
			)}
			<Lightbox
				photos={items}
				index={open}
				names={names}
				onIndex={setOpen}
				canLoadMore={photos.hasNextPage}
				onNeedMore={() => void photos.fetchNextPage()}
			/>
		</>
	);
}

/** Full-size viewer: native <dialog>; ←/→ to move, Esc to close. */
function Lightbox({
	photos,
	index,
	names,
	onIndex,
	canLoadMore,
	onNeedMore,
}: {
	photos: GalleryPhoto[];
	index: number | null;
	names: Map<string, string>;
	onIndex: (i: number | null) => void;
	canLoadMore: boolean;
	onNeedMore: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const open = index !== null;
	useEffect(() => {
		const d = ref.current;
		if (!d) return;
		if (open && !d.open) d.showModal();
		if (!open && d.open) d.close();
	}, [open]);

	// Prefetch the next page when the viewer reaches the last loaded photo.
	useEffect(() => {
		if (index !== null && index >= photos.length - 2 && canLoadMore)
			onNeedMore();
	}, [index, photos.length, canLoadMore, onNeedMore]);

	const p = index === null ? null : photos[index];
	const go = (by: -1 | 1) => {
		if (index === null) return;
		const next = index + by;
		if (next >= 0 && next < photos.length) onIndex(next);
	};

	return (
		<dialog
			ref={ref}
			aria-label="Photo viewer"
			onCancel={(e) => {
				e.preventDefault();
				onIndex(null);
			}}
			onKeyDown={(e) => {
				if (e.key === "ArrowLeft") go(-1);
				if (e.key === "ArrowRight") go(1);
			}}
			className="m-0 h-dvh max-h-none w-full max-w-none bg-bg/95 p-0 text-ink backdrop:bg-black/80"
		>
			{p && index !== null && (
				<div className="flex h-full flex-col">
					<div className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-line px-3 sm:px-6">
						<p className="label truncate">
							<span className="text-accent">
								[ {index + 1} / {photos.length} ]
							</span>{" "}
							{names.get(p.categoryId)}
						</p>
						<button
							type="button"
							onClick={() => onIndex(null)}
							aria-label="Close"
							className="grid size-11 place-items-center rounded-md text-ink-2 hover:bg-surface hover:text-ink"
						>
							<XIcon />
						</button>
					</div>
					<div className="relative flex min-h-0 flex-1 items-center justify-center p-3 sm:p-8">
						<img
							key={p.id}
							src={p.url}
							alt={
								p.caption ??
								`${names.get(p.categoryId) ?? ""} ${index + 1} of ${photos.length}`
							}
							className="fade-in max-h-full max-w-full rounded-md object-contain"
						/>
						<NavButton
							side="left"
							disabled={index === 0}
							onClick={() => go(-1)}
						/>
						<NavButton
							side="right"
							disabled={index === photos.length - 1}
							onClick={() => go(1)}
						/>
					</div>
					{(p.caption || p.link) && (
						<div className="mx-auto max-h-[30dvh] w-full max-w-2xl shrink-0 overflow-y-auto border-t border-line px-4 py-3 sm:px-6">
							{p.caption && (
								<p className="py-1 text-sm leading-relaxed whitespace-pre-line text-ink [overflow-wrap:anywhere]">
									{p.caption}
								</p>
							)}
							{p.link && <PhotoLink link={p.link} className="py-1" />}
						</div>
					)}
				</div>
			)}
		</dialog>
	);
}

/**
 * A photo's link: its text, opening the address in a new tab. The schema only
 * lets http(s) addresses through, and the team sets them, but they still lead
 * off the site, so no opener, referrer or ranking credit.
 */
function PhotoLink({
	link,
	className = "",
}: {
	link: GalleryLink;
	className?: string;
}) {
	return (
		<a
			href={link.url}
			target="_blank"
			rel="noopener noreferrer nofollow"
			className={`flex min-h-11 items-center gap-1.5 text-[0.8125rem] font-medium text-accent hover:underline ${className}`}
		>
			<span className="min-w-0 truncate">{link.text}</span>
			<ExternalIcon className="size-3.5 shrink-0" />
			<span className="sr-only"> (opens in a new tab)</span>
		</a>
	);
}

function NavButton({
	side,
	disabled,
	onClick,
}: {
	side: "left" | "right";
	disabled: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			aria-label={side === "left" ? "Previous photo" : "Next photo"}
			className={`absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-md border border-line-strong bg-bg/80 text-ink hover:bg-surface disabled:opacity-0 ${side === "left" ? "left-3 sm:left-6" : "right-3 sm:right-6"}`}
		>
			{side === "left" ? <ChevronLeftIcon /> : <ChevronRightIcon />}
		</button>
	);
}

function GridSkeleton() {
	return (
		<div
			aria-busy="true"
			className="mt-6 columns-2 gap-3 sm:columns-3 lg:columns-4"
		>
			<output className="sr-only">Loading photos…</output>
			{[64, 40, 52, 44, 60, 36, 48, 56].map((h) => (
				<div
					key={h}
					className="skeleton mb-3 rounded-md"
					style={{ height: `${h * 4}px` }}
				/>
			))}
		</div>
	);
}

function LoadError({ onRetry }: { onRetry: () => void }) {
	return (
		<div role="alert" className="frame p-8">
			<p className="label flex items-center gap-2">
				<span className="size-1.5 rounded-full bg-error" />
				Error
			</p>
			<p className="mt-3 font-display text-xl font-bold">
				Couldn’t load the gallery.
			</p>
			<button
				type="button"
				onClick={onRetry}
				className="mt-5 inline-flex min-h-11 items-center rounded-md border border-line-strong px-5 text-sm text-ink hover:border-ink-2"
			>
				Try again
			</button>
		</div>
	);
}

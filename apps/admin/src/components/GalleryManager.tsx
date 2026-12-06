import { isApiError } from "@lqz/chat-core/api/client";
import {
	createGalleryCategory,
	deleteGalleryCategory,
	deleteGalleryPhoto,
	moveGalleryPhoto,
	renameGalleryCategory,
	reorderGalleryCategories,
	setGalleryCaption,
	setGalleryLink,
	uploadGalleryPhoto,
} from "@lqz/chat-core/api/endpoints";
import {
	GALLERY_ACCEPT,
	GALLERY_CATEGORY_MAX,
	type GalleryCategory,
	type GalleryLink,
	type GalleryPhoto,
	MAX_GALLERY_CAPTION,
	MAX_GALLERY_LINK_TEXT,
	MAX_GALLERY_LINK_URL,
} from "@lqz/chat-core/api/schemas";
import { ConfirmDialog } from "@lqz/chat-ui/ConfirmDialog";
import {
	ChevronDownIcon,
	ImageIcon,
	LinkIcon,
	PencilIcon,
	PlusIcon,
	TrashIcon,
	UploadIcon,
} from "@lqz/chat-ui/icons";
import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { type FormEvent, useId, useMemo, useRef, useState } from "react";
import { parseLinkDraft, sameLink } from "#/lib/galleryLink";
import {
	galleryCategoriesQuery,
	galleryPhotosQuery,
	inboxKeys,
} from "#/lib/inboxQueries";
import { AudienceChip, AudienceDialog } from "./GalleryAudience";
import { useInbox } from "./InboxProvider";

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPTED = new Set(GALLERY_ACCEPT.split(","));

const errorText = (e: unknown) =>
	isApiError(e) && !e.isUnavailable
		? e.message
		: "Couldn’t reach the server. Try again.";

/** The customers' Gallery (inside the chat area), by category (docs/api/gallery-v1.md). */
export function GalleryManager() {
	const { user } = useInbox();
	const qc = useQueryClient();
	const categories = useQuery(galleryCategoriesQuery(user.id));
	const [picked, setPicked] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const list = categories.data ?? [];
	const selected = list.find((c) => c.id === picked) ?? list[0] ?? null;
	const refresh = () =>
		qc.invalidateQueries({ queryKey: inboxKeys.gallery(user.id) });

	return (
		<div className="min-h-0 flex-1 overflow-y-auto">
			<div className="enter mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
				<header className="border-b border-line pb-6">
					<p className="label">Website</p>
					<h1 className="mt-2 font-display text-[clamp(1.75rem,3vw,2.25rem)] leading-tight font-semibold tracking-tight">
						Gallery
					</h1>
					<p className="mt-2 max-w-xl text-sm text-ink-2">
						Photos signed-in customers see in the Gallery, next to their chat.
						Each category is a tab there, in the order below.
					</p>
				</header>

				{error && (
					<p
						role="alert"
						className="mt-6 flex items-center justify-between gap-3 rounded-xl border border-error/40 bg-error/10 px-4 py-2 text-sm"
					>
						{error}
						<button
							type="button"
							onClick={() => setError(null)}
							className="min-h-9 shrink-0 tabular-nums text-xs text-ink-2 hover:text-ink"
						>
							Dismiss
						</button>
					</p>
				)}

				{categories.isPending ? (
					<div
						aria-busy="true"
						className="mt-8 grid gap-8 lg:grid-cols-[17rem_1fr]"
					>
						<div className="skeleton h-56 rounded-md" />
						<div className="skeleton h-80 rounded-md" />
					</div>
				) : categories.isError ? (
					<div
						role="alert"
						className="frame mt-10 p-8 text-center text-sm text-ink-2"
					>
						<p className="font-display text-lg text-ink">
							Couldn’t load the gallery.
						</p>
						<button
							type="button"
							onClick={() => void categories.refetch()}
							className="mt-4 min-h-11 rounded-md border border-line-strong px-4 text-ink hover:bg-surface"
						>
							Retry
						</button>
					</div>
				) : (
					<div className="mt-8 grid gap-8 lg:grid-cols-[17rem_1fr]">
						<CategoryList
							categories={list}
							selectedId={selected?.id ?? null}
							onSelect={setPicked}
							onChanged={refresh}
							onError={setError}
						/>
						{selected ? (
							<PhotoPanel
								key={selected.id}
								category={selected}
								categories={list}
								onChanged={refresh}
								onError={setError}
							/>
						) : (
							<div className="velvet frame grid min-h-64 place-items-center p-8 text-center">
								<div className="max-w-sm">
									<ImageIcon className="mx-auto size-8 text-ink-2" />
									<p className="mt-4 font-display text-lg font-bold">
										Add a category first
									</p>
									<p className="mt-1 text-sm text-ink-2">
										Its name becomes a tab in the customers’ Gallery. Then add
										photos to it.
									</p>
								</div>
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}

function CategoryList({
	categories,
	selectedId,
	onSelect,
	onChanged,
	onError,
}: {
	categories: GalleryCategory[];
	selectedId: string | null;
	onSelect: (id: string) => void;
	onChanged: () => Promise<unknown>;
	onError: (msg: string | null) => void;
}) {
	const { user } = useInbox();
	const qc = useQueryClient();
	const [name, setName] = useState("");
	const [renaming, setRenaming] = useState<string | null>(null);
	const [deleting, setDeleting] = useState<GalleryCategory | null>(null);
	const inputId = useId();

	const create = useMutation({
		mutationFn: (n: string) => createGalleryCategory(n),
		onSuccess: (c) => {
			setName("");
			onError(null);
			onSelect(c.id);
			void onChanged();
		},
		onError: (e) => onError(errorText(e)),
	});
	const reorder = useMutation({
		mutationFn: (ids: string[]) => reorderGalleryCategories(ids),
		onMutate: (ids) => {
			// Optimistic: show the new order at once.
			const key = inboxKeys.galleryCategories(user.id);
			const prev = qc.getQueryData<GalleryCategory[]>(key);
			if (prev) {
				const byId = new Map(prev.map((c) => [c.id, c]));
				qc.setQueryData(
					key,
					ids.map((id) => byId.get(id)).filter((c) => c !== undefined),
				);
			}
		},
		onError: (e) => onError(errorText(e)),
		onSettled: () => void onChanged(),
	});
	const remove = useMutation({
		mutationFn: (id: string) => deleteGalleryCategory(id),
		onSuccess: () => {
			setDeleting(null);
			onError(null);
			void onChanged();
		},
	});

	const move = (index: number, by: -1 | 1) => {
		const ids = categories.map((c) => c.id);
		const j = index + by;
		if (j < 0 || j >= ids.length) return;
		[ids[index], ids[j]] = [ids[j], ids[index]];
		reorder.mutate(ids);
	};

	const submit = (e: FormEvent) => {
		e.preventDefault();
		const n = name.trim();
		if (n) create.mutate(n);
	};

	return (
		<section aria-labelledby="gal-cats">
			<h2 id="gal-cats" className="label mb-3">
				Categories
			</h2>
			{categories.length > 0 && (
				<ul className="stagger space-y-1">
					{categories.map((c, i) => {
						const active = c.id === selectedId;
						if (renaming === c.id) {
							return (
								<li key={c.id}>
									<RenameForm
										category={c}
										onDone={() => {
											setRenaming(null);
											void onChanged();
										}}
										onCancel={() => setRenaming(null)}
									/>
								</li>
							);
						}
						return (
							<li
								key={c.id}
								className={`flex items-center rounded-md ${active ? "bg-surface" : "hover:bg-bg-2"}`}
							>
								<button
									type="button"
									onClick={() => onSelect(c.id)}
									aria-current={active ? "true" : undefined}
									className={`flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 px-3 text-left text-sm ${active ? "text-ink" : "text-ink-2 hover:text-ink"}`}
								>
									<span className="truncate">{c.name}</span>
									<span className="tabular-nums text-[0.6875rem] text-ink-2 tabular-nums">
										{c.photoCount}
									</span>
								</button>
								{active && (
									<span className="flex shrink-0 items-center pr-1">
										<IconButton
											label={`Move ${c.name} up`}
											disabled={i === 0 || reorder.isPending}
											onClick={() => move(i, -1)}
										>
											<ChevronDownIcon className="size-4 rotate-180" />
										</IconButton>
										<IconButton
											label={`Move ${c.name} down`}
											disabled={
												i === categories.length - 1 || reorder.isPending
											}
											onClick={() => move(i, 1)}
										>
											<ChevronDownIcon className="size-4" />
										</IconButton>
										<IconButton
											label={`Rename ${c.name}`}
											onClick={() => setRenaming(c.id)}
										>
											<PencilIcon />
										</IconButton>
										<IconButton
											label={`Delete ${c.name}`}
											onClick={() => {
												remove.reset();
												setDeleting(c);
											}}
										>
											<TrashIcon />
										</IconButton>
									</span>
								)}
							</li>
						);
					})}
				</ul>
			)}

			<form onSubmit={submit} className="mt-4 flex gap-2">
				<label htmlFor={inputId} className="sr-only">
					New category name
				</label>
				<input
					id={inputId}
					value={name}
					onChange={(e) => setName(e.target.value)}
					maxLength={GALLERY_CATEGORY_MAX}
					placeholder="New category"
					className="min-h-11 min-w-0 flex-1 rounded-md border border-line-strong bg-bg px-3 text-sm placeholder:text-ink-2 focus:border-accent-2 focus:outline-none"
				/>
				<button
					type="submit"
					disabled={!name.trim() || create.isPending}
					className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-line-strong px-3 text-sm text-ink hover:border-ink-2 disabled:opacity-50"
				>
					<PlusIcon />
					Add
				</button>
			</form>

			<ConfirmDialog
				open={deleting !== null}
				title={`Delete “${deleting?.name ?? ""}”?`}
				confirmLabel="Delete category"
				busy={remove.isPending}
				error={remove.isError ? errorText(remove.error) : null}
				onConfirm={() => deleting && remove.mutate(deleting.id)}
				onCancel={() => setDeleting(null)}
			>
				{deleting && deleting.photoCount > 0
					? `Its ${deleting.photoCount} ${deleting.photoCount === 1 ? "photo is" : "photos are"} deleted too and disappear from the customers’ Gallery. This can’t be undone.`
					: "It disappears from the customers’ Gallery. This can’t be undone."}
			</ConfirmDialog>
		</section>
	);
}

function RenameForm({
	category,
	onDone,
	onCancel,
}: {
	category: GalleryCategory;
	onDone: () => void;
	onCancel: () => void;
}) {
	const [value, setValue] = useState(category.name);
	const rename = useMutation({
		mutationFn: (n: string) => renameGalleryCategory(category.id, n),
		onSuccess: onDone,
	});
	const id = useId();
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				const n = value.trim();
				if (n === category.name) onCancel();
				else if (n) rename.mutate(n);
			}}
			className="rounded-md bg-surface p-2"
		>
			<label htmlFor={id} className="sr-only">
				Category name
			</label>
			<input
				id={id}
				value={value}
				onChange={(e) => setValue(e.target.value)}
				onKeyDown={(e) => e.key === "Escape" && onCancel()}
				maxLength={GALLERY_CATEGORY_MAX}
				// biome-ignore lint/a11y/noAutofocus: the user just asked to rename this row
				autoFocus
				className="min-h-10 w-full rounded-md border border-accent-2 bg-bg px-3 text-sm focus:outline-none"
			/>
			{rename.isError && (
				<p role="alert" className="mt-2 text-xs text-error">
					{errorText(rename.error)}
				</p>
			)}
			<div className="mt-2 flex justify-end gap-2">
				<button
					type="button"
					onClick={onCancel}
					className="min-h-9 rounded-md px-3 text-xs text-ink-2 hover:text-ink"
				>
					Cancel
				</button>
				<button
					type="submit"
					disabled={!value.trim() || rename.isPending}
					className="min-h-9 rounded-md bg-accent px-3 text-xs font-medium text-bg disabled:opacity-50"
				>
					{rename.isPending ? "Saving…" : "Save"}
				</button>
			</div>
		</form>
	);
}

type Upload = {
	key: string;
	name: string;
	progress: number;
	error: string | null;
	done: boolean;
};

function PhotoPanel({
	category,
	categories,
	onChanged,
	onError,
}: {
	category: GalleryCategory;
	categories: GalleryCategory[];
	onChanged: () => Promise<unknown>;
	onError: (msg: string | null) => void;
}) {
	const { user } = useInbox();
	const photos = useInfiniteQuery(galleryPhotosQuery(user.id, category.id));
	const items = useMemo(
		() => photos.data?.pages.flatMap((p) => p.photos) ?? [],
		[photos.data],
	);
	const fileInput = useRef<HTMLInputElement>(null);
	const [uploads, setUploads] = useState<Upload[]>([]);
	const [dragging, setDragging] = useState(false);
	const [deleting, setDeleting] = useState<GalleryPhoto | null>(null);
	const [audienceFor, setAudienceFor] = useState<GalleryPhoto | null>(null);

	const patch = (key: string, p: Partial<Upload>) =>
		setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...p } : x)));

	/** Uploads one after another; each row shows its own progress or error. */
	const addFiles = async (files: File[]) => {
		const queued = files.map((f, i) => ({
			file: f,
			key: `${Date.now()}-${i}-${f.name}`,
		}));
		setUploads((u) => [
			...u.filter((x) => !x.done),
			...queued.map(({ file, key }) => ({
				key,
				name: file.name,
				progress: 0,
				error: !ACCEPTED.has(file.type)
					? "Not a photo (JPEG, PNG, GIF or WebP)."
					: file.size > MAX_BYTES
						? "Larger than 10 MB."
						: null,
				done: false,
			})),
		]);
		let added = false;
		for (const { file, key } of queued) {
			if (!ACCEPTED.has(file.type) || file.size > MAX_BYTES) continue;
			try {
				await uploadGalleryPhoto(category.id, file, file.name, {
					onProgress: (p) => patch(key, { progress: p }),
				});
				patch(key, { progress: 1, done: true });
				added = true;
			} catch (e) {
				patch(key, { error: errorText(e) });
			}
		}
		if (added) {
			await onChanged();
			setUploads((u) => u.filter((x) => !x.done));
		}
	};

	const move = useMutation({
		mutationFn: ({ id, to }: { id: string; to: string }) =>
			moveGalleryPhoto(id, to),
		onSuccess: () => {
			onError(null);
			void onChanged();
		},
		onError: (e) => onError(errorText(e)),
	});
	const remove = useMutation({
		mutationFn: (id: string) => deleteGalleryPhoto(id),
		onSuccess: () => {
			setDeleting(null);
			void onChanged();
		},
	});

	const pending = uploads.filter((u) => !u.done);

	return (
		<section
			aria-labelledby="gal-photos"
			onDragOver={(e) => {
				if (!e.dataTransfer.types.includes("Files")) return;
				e.preventDefault();
				setDragging(true);
			}}
			onDragLeave={(e) => {
				if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
				setDragging(false);
			}}
			onDrop={(e) => {
				e.preventDefault();
				setDragging(false);
				void addFiles([...e.dataTransfer.files]);
			}}
			className={`view-in min-w-0 rounded-md transition-[outline-color] ${dragging ? "outline-2 outline-offset-4 outline-accent-2 outline-dashed" : "outline-transparent"}`}
		>
			<div className="mb-4 flex flex-wrap items-end justify-between gap-3">
				<div className="min-w-0">
					<h2
						id="gal-photos"
						className="truncate font-display text-xl font-semibold tracking-tight"
					>
						{category.name}
					</h2>
					<p className="tabular-nums text-[0.6875rem] text-ink-2">
						{category.photoCount}{" "}
						{category.photoCount === 1 ? "photo" : "photos"} · drop files here
						or
					</p>
				</div>
				<input
					ref={fileInput}
					type="file"
					accept={GALLERY_ACCEPT}
					multiple
					hidden
					onChange={(e) => {
						const files = [...(e.target.files ?? [])];
						e.target.value = "";
						if (files.length) void addFiles(files);
					}}
				/>
				<button
					type="button"
					onClick={() => fileInput.current?.click()}
					className="inline-flex min-h-11 items-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-bg hover:bg-accent-hi active:scale-[0.98]"
				>
					<UploadIcon />
					Add photos
				</button>
			</div>

			{pending.length > 0 && (
				<ul className="mb-4 divide-y divide-line rounded-md border border-line">
					{pending.map((u) => (
						<li
							key={u.key}
							className="flex items-center gap-3 px-4 py-2.5 text-sm"
						>
							<span className="min-w-0 flex-1 truncate">{u.name}</span>
							{u.error ? (
								<span className="shrink-0 text-xs text-error">{u.error}</span>
							) : (
								<span
									className="h-1 w-24 shrink-0 overflow-hidden rounded-full bg-line"
									role="progressbar"
									aria-label={`Uploading ${u.name}`}
									aria-valuenow={Math.round(u.progress * 100)}
								>
									<span
										className="block h-full rounded-full bg-accent-2 transition-[width]"
										style={{ width: `${u.progress * 100}%` }}
									/>
								</span>
							)}
						</li>
					))}
				</ul>
			)}

			{photos.isPending ? (
				<div
					aria-busy="true"
					className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"
				>
					{["a", "b", "c", "d"].map((k) => (
						<div key={k} className="skeleton aspect-square rounded-md" />
					))}
				</div>
			) : photos.isError ? (
				<div
					role="alert"
					className="rounded-md border border-line p-6 text-sm text-ink-2"
				>
					Couldn’t load the photos.{" "}
					<button
						type="button"
						onClick={() => void photos.refetch()}
						className="min-h-11 text-accent-2 hover:underline"
					>
						Retry
					</button>
				</div>
			) : items.length === 0 ? (
				<button
					type="button"
					onClick={() => fileInput.current?.click()}
					className="velvet grid min-h-56 w-full place-items-center rounded-md border border-dashed border-line-strong p-8 text-center text-sm text-ink-2 hover:border-ink-2 hover:text-ink"
				>
					<span>
						<UploadIcon className="mx-auto size-6" />
						<span className="mt-3 block">
							No photos in {category.name} yet. Drop photos here or choose
							files.
						</span>
					</span>
				</button>
			) : (
				<>
					<ul className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
						{items.map((p) => (
							<li
								key={p.id}
								className="flex flex-col overflow-hidden rounded-md border border-line bg-bg-2"
							>
								<div className="group relative aspect-square">
									<img
										src={p.url}
										alt={
											p.caption ??
											`${category.name}, ${new Date(p.createdAt).toLocaleDateString()}`
										}
										loading="lazy"
										decoding="async"
										className="size-full object-cover"
									/>
									<div className="absolute top-2 left-2">
										<AudienceChip photo={p} onClick={() => setAudienceFor(p)} />
									</div>
									<div className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-black/70 p-1.5 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
										<label className="sr-only" htmlFor={`mv-${p.id}`}>
											Move to category
										</label>
										<select
											id={`mv-${p.id}`}
											value={p.categoryId}
											disabled={move.isPending || categories.length < 2}
											onChange={(e) =>
												move.mutate({ id: p.id, to: e.target.value })
											}
											className="min-h-9 min-w-0 flex-1 rounded-[4px] border border-line-strong bg-bg px-2 text-xs text-ink"
										>
											{categories.map((c) => (
												<option key={c.id} value={c.id}>
													{c.id === p.categoryId
														? `In ${c.name}`
														: `Move to ${c.name}`}
												</option>
											))}
										</select>
										<button
											type="button"
											aria-label="Delete photo"
											onClick={() => {
												remove.reset();
												setDeleting(p);
											}}
											className="grid size-9 shrink-0 place-items-center rounded-[4px] text-ink hover:bg-error/20 hover:text-error"
										>
											<TrashIcon />
										</button>
									</div>
								</div>
								<CaptionEditor photo={p} onChanged={onChanged} />
							</li>
						))}
					</ul>
					{photos.hasNextPage && (
						<button
							type="button"
							onClick={() => void photos.fetchNextPage()}
							disabled={photos.isFetchingNextPage}
							className="mx-auto mt-6 flex min-h-11 items-center rounded-md border border-line-strong px-4 text-sm text-ink hover:border-ink-2 disabled:opacity-60"
						>
							{photos.isFetchingNextPage ? "Loading…" : "Load more"}
						</button>
					)}
				</>
			)}

			<AudienceDialog
				photo={audienceFor}
				onClose={() => setAudienceFor(null)}
				onSaved={onChanged}
			/>

			<ConfirmDialog
				open={deleting !== null}
				title="Delete this photo?"
				confirmLabel="Delete photo"
				busy={remove.isPending}
				error={remove.isError ? errorText(remove.error) : null}
				onConfirm={() => deleting && remove.mutate(deleting.id)}
				onCancel={() => setDeleting(null)}
			>
				It disappears from the customers’ Gallery. This can’t be undone.
			</ConfirmDialog>
		</section>
	);
}

/**
 * The photo's text and optional link, shown under it in the customers'
 * Gallery. One form saves both; only what changed is sent.
 */
function CaptionEditor({
	photo,
	onChanged,
}: {
	photo: GalleryPhoto;
	onChanged: () => Promise<unknown>;
}) {
	const [editing, setEditing] = useState(false);
	const [draft, setDraft] = useState("");
	const [linkText, setLinkText] = useState("");
	const [linkUrl, setLinkUrl] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	const id = useId();
	const save = useMutation({
		mutationFn: async (next: {
			caption?: string | null;
			link?: GalleryLink | null;
		}) => {
			if (next.caption !== undefined)
				await setGalleryCaption(photo.id, next.caption);
			if (next.link !== undefined) await setGalleryLink(photo.id, next.link);
		},
		onSettled: () => onChanged(),
		onSuccess: () => setEditing(false),
	});

	if (!editing) {
		const empty = !photo.caption && !photo.link;
		return (
			<button
				type="button"
				onClick={() => {
					setDraft(photo.caption ?? "");
					setLinkText(photo.link?.text ?? "");
					setLinkUrl(photo.link?.url ?? "");
					setProblem(null);
					save.reset();
					setEditing(true);
				}}
				title={
					empty ? "Add text or a link under this photo" : "Edit text and link"
				}
				className="min-h-11 w-full border-t border-line px-3 py-2 text-left text-xs leading-relaxed hover:bg-surface"
			>
				{photo.caption && (
					<span className="line-clamp-3 whitespace-pre-line text-ink [overflow-wrap:anywhere]">
						{photo.caption}
					</span>
				)}
				{photo.link && (
					<span
						className={`flex min-w-0 items-center gap-1.5 text-accent-2 ${photo.caption ? "mt-1" : ""}`}
					>
						<LinkIcon className="size-3.5 shrink-0" />
						<span className="truncate">{photo.link.text}</span>
					</span>
				)}
				{empty && (
					<span className="inline-flex items-center gap-1.5 text-ink-2">
						<PencilIcon className="size-3.5" />
						Add text or link
					</span>
				)}
			</button>
		);
	}

	const field =
		"block w-full rounded-md border border-line-strong bg-bg px-2.5 text-xs text-ink placeholder:text-ink-2/60 focus:border-accent-2 focus:outline-none";
	const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
		if (e.key === "Escape") setEditing(false);
		if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			(e.currentTarget as HTMLInputElement).form?.requestSubmit();
		}
	};
	const error = problem ?? (save.isError ? errorText(save.error) : null);

	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				const parsed = parseLinkDraft(linkText, linkUrl);
				if ("error" in parsed) {
					setProblem(parsed.error);
					return;
				}
				setProblem(null);
				const caption = draft.trim();
				const next: { caption?: string | null; link?: GalleryLink | null } = {};
				if (caption !== (photo.caption ?? "")) next.caption = caption || null;
				if (!sameLink(parsed.link, photo.link)) next.link = parsed.link;
				if (Object.keys(next).length === 0) setEditing(false);
				else save.mutate(next);
			}}
			className="space-y-2 border-t border-line p-2"
		>
			<div>
				<label htmlFor={`${id}-text`} className="sr-only">
					Text under this photo
				</label>
				<textarea
					id={`${id}-text`}
					value={draft}
					rows={3}
					maxLength={MAX_GALLERY_CAPTION}
					onChange={(e) => setDraft(e.target.value)}
					onKeyDown={onKeyDown}
					placeholder="Text customers see under the photo"
					// biome-ignore lint/a11y/noAutofocus: the user just asked to edit this text
					autoFocus
					className={`${field} resize-y py-2 leading-relaxed`}
				/>
				<span className="mt-0.5 block text-right tabular-nums text-[0.625rem] text-ink-2 tabular-nums">
					{draft.length}/{MAX_GALLERY_CAPTION}
				</span>
			</div>
			<fieldset className="space-y-1.5">
				<legend className="mb-1 flex items-center gap-1.5 text-[0.6875rem] text-ink-2">
					<LinkIcon className="size-3.5" />
					Link (optional)
				</legend>
				<label htmlFor={`${id}-ltext`} className="sr-only">
					Link text
				</label>
				<input
					id={`${id}-ltext`}
					value={linkText}
					maxLength={MAX_GALLERY_LINK_TEXT}
					onChange={(e) => {
						setLinkText(e.target.value);
						setProblem(null);
					}}
					onKeyDown={onKeyDown}
					placeholder="Text shown, e.g. Order now"
					className={`${field} min-h-9`}
				/>
				<label htmlFor={`${id}-lurl`} className="sr-only">
					Link address
				</label>
				<input
					id={`${id}-lurl`}
					type="url"
					inputMode="url"
					autoCapitalize="off"
					autoCorrect="off"
					spellCheck={false}
					value={linkUrl}
					maxLength={MAX_GALLERY_LINK_URL}
					onChange={(e) => {
						setLinkUrl(e.target.value);
						setProblem(null);
					}}
					onKeyDown={onKeyDown}
					placeholder="Where it goes, e.g. https://…"
					className={`${field} min-h-9 tabular-nums`}
				/>
			</fieldset>
			{error && (
				<p role="alert" className="text-xs text-error">
					{error}
				</p>
			)}
			<div className="flex justify-end gap-1">
				<button
					type="button"
					onClick={() => setEditing(false)}
					className="min-h-9 rounded-md px-2.5 text-xs text-ink-2 hover:text-ink"
				>
					Cancel
				</button>
				<button
					type="submit"
					disabled={save.isPending}
					className="min-h-9 rounded-md bg-accent px-2.5 text-xs font-medium text-bg disabled:opacity-50"
				>
					{save.isPending ? "Saving…" : "Save"}
				</button>
			</div>
		</form>
	);
}

function IconButton({
	label,
	onClick,
	disabled,
	children,
}: {
	label: string;
	onClick: () => void;
	disabled?: boolean;
	children: React.ReactNode;
}) {
	return (
		<button
			type="button"
			aria-label={label}
			title={label}
			onClick={onClick}
			disabled={disabled}
			className="grid size-9 place-items-center rounded-md text-ink-2 hover:bg-bg-2 hover:text-ink disabled:opacity-30"
		>
			{children}
		</button>
	);
}

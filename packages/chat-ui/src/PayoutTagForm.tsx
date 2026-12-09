import { isApiError } from "@lqz/chat-core/api/client";
import {
	addPayoutTag,
	deletePayoutTag,
	updatePayoutTag,
} from "@lqz/chat-core/api/endpoints";
import {
	MAX_PAYOUT_TAGS,
	type PayoutTag,
} from "@lqz/chat-core/api/schemas";
import { chatKeys, payoutTagsQuery } from "@lqz/chat-core/chat/queries";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { ImageIcon, TrashIcon, WalletIcon } from "./icons";
import { PayoutImageError, preparePayoutImage } from "./payoutImage";

const MAX_NAME = 60;

const errorText = (e: unknown) =>
	isApiError(e) && !e.isUnavailable
		? e.message
		: "Couldn’t save. Try again.";

/**
 * The player's payout tags (up to 5): each has a tag name and an optional
 * image (QR code or screenshot), so the team knows where to send a cashout
 * (docs/api/cashout-v1.md). Used in the profile menu and the chat header.
 */
export function PayoutTagForm({ userId }: { userId: string }) {
	const tags = useQuery(payoutTagsQuery(userId));
	// "new" = the add form; a tag id = that tag's edit form; null = none open.
	const [editing, setEditing] = useState<string | "new" | null>(null);

	if (tags.isPending) {
		return <div aria-busy="true" className="skeleton h-24 rounded-md" />;
	}
	if (tags.isError) {
		return (
			<p role="alert" className="text-sm text-ink-2">
				Couldn’t load your tags.{" "}
				<button
					type="button"
					onClick={() => void tags.refetch()}
					className="min-h-11 text-accent-2 hover:underline"
				>
					Retry
				</button>
			</p>
		);
	}
	const list = tags.data;
	const full = list.length >= MAX_PAYOUT_TAGS;

	return (
		<div className="space-y-3">
			{list.length === 0 && editing !== "new" && (
				<p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-sm text-ink-2">
					No tags yet. Add the tag the team should pay.
				</p>
			)}
			<ul className="space-y-2">
				{list.map((t) =>
					editing === t.id ? (
						<li key={t.id}>
							<TagEditor
								userId={userId}
								tag={t}
								onDone={() => setEditing(null)}
							/>
						</li>
					) : (
						<li key={t.id}>
							<TagCard
								userId={userId}
								tag={t}
								onEdit={() => setEditing(t.id)}
							/>
						</li>
					),
				)}
			</ul>
			{editing === "new" ? (
				<TagEditor userId={userId} onDone={() => setEditing(null)} />
			) : (
				<button
					type="button"
					onClick={() => setEditing("new")}
					disabled={full}
					className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-line-strong text-sm font-semibold text-ink transition-colors hover:border-accent-2 hover:text-accent-2 disabled:opacity-50 disabled:hover:border-line-strong disabled:hover:text-ink"
				>
					<span aria-hidden="true" className="text-lg leading-none">
						+
					</span>
					{full ? `Up to ${MAX_PAYOUT_TAGS} tags` : "Add a tag"}
				</button>
			)}
			<p className="text-xs text-ink-2">
				Only the support team can see your tags. They use them to send your
				cashout.
			</p>
		</div>
	);
}

/** One saved tag: picture (opens full size), name, Edit and Remove. */
function TagCard({
	userId,
	tag,
	onEdit,
}: {
	userId: string;
	tag: PayoutTag;
	onEdit: () => void;
}) {
	const qc = useQueryClient();
	const remove = useMutation({
		mutationFn: () => deletePayoutTag(tag.id),
		onSuccess: () =>
			qc.setQueryData<PayoutTag[]>(chatKeys.payoutTags(userId), (old) =>
				old?.filter((t) => t.id !== tag.id),
			),
	});
	const link =
		"min-h-9 rounded-[4px] px-1 text-xs text-accent-2 hover:underline disabled:opacity-50 disabled:no-underline";

	return (
		<div className="flex items-center gap-3 rounded-lg border border-line bg-bg/60 p-2.5">
			{tag.imageUrl ? (
				<a
					href={tag.imageUrl}
					target="_blank"
					rel="noreferrer"
					title="Open image"
					className="shrink-0 overflow-hidden rounded-md ring-1 ring-line transition-transform hover:scale-[1.03]"
				>
					<img
						src={tag.imageUrl}
						alt={`Image for ${tag.name}`}
						className="size-14 object-cover"
					/>
				</a>
			) : (
				<span className="grid size-14 shrink-0 place-items-center rounded-md bg-surface text-ink-2 ring-1 ring-line">
					<WalletIcon className="size-6" />
				</span>
			)}
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm font-semibold text-ink">{tag.name}</p>
				<div className="mt-0.5 flex items-center gap-2">
					<button
						type="button"
						onClick={onEdit}
						disabled={remove.isPending}
						className={link}
					>
						Edit
					</button>
					<button
						type="button"
						onClick={() => remove.mutate()}
						disabled={remove.isPending}
						className={`${link} inline-flex items-center gap-1 text-error`}
					>
						<TrashIcon className="size-3.5" />
						{remove.isPending ? "Removing…" : "Remove"}
					</button>
				</div>
				{remove.isError && (
					<p role="alert" className="text-xs text-error">
						{errorText(remove.error)}
					</p>
				)}
			</div>
		</div>
	);
}

/** Add a tag (no `tag`) or change one: name + image drop area with a live preview. */
function TagEditor({
	userId,
	tag,
	onDone,
}: {
	userId: string;
	tag?: PayoutTag;
	onDone: () => void;
}) {
	const qc = useQueryClient();
	const [name, setName] = useState(tag?.name ?? "");
	const [image, setImage] = useState<{ blob: Blob; preview: string } | null>(
		null,
	);
	const [removeImage, setRemoveImage] = useState(false);
	const [localError, setLocalError] = useState<string | null>(null);
	const [dragging, setDragging] = useState(false);
	const file = useRef<HTMLInputElement>(null);
	const nameId = useId();

	useEffect(
		() => () => {
			if (image) URL.revokeObjectURL(image.preview);
		},
		[image],
	);

	const save = useMutation({
		mutationFn: () => {
			const input = {
				name: name.trim(),
				image: image?.blob,
				imageName: image?.blob.type === "image/webp" ? "tag.webp" : "tag.jpg",
				removeImage: removeImage && !image,
			};
			return tag ? updatePayoutTag(tag.id, input) : addPayoutTag(input);
		},
		onSuccess: (saved) => {
			qc.setQueryData<PayoutTag[]>(chatKeys.payoutTags(userId), (old = []) =>
				tag
					? old.map((t) => (t.id === saved.id ? saved : t))
					: [...old, saved],
			);
			onDone();
		},
	});

	const shown = image?.preview ?? (removeImage ? null : tag?.imageUrl) ?? null;
	const trimmed = name.trim();
	const dirty =
		!tag || trimmed !== tag.name || image !== null || removeImage;

	const pick = async (f: File) => {
		setLocalError(null);
		try {
			const blob = await preparePayoutImage(f);
			setImage({ blob, preview: URL.createObjectURL(blob) });
			setRemoveImage(false);
		} catch (e) {
			setLocalError(
				e instanceof PayoutImageError
					? e.message
					: "This image couldn’t be used.",
			);
		}
	};
	const submit = (e: FormEvent) => {
		e.preventDefault();
		if (trimmed && dirty && !save.isPending) save.mutate();
	};
	const error = localError ?? (save.error ? errorText(save.error) : null);

	return (
		<form
			onSubmit={submit}
			className="space-y-3 rounded-lg border border-line-strong bg-bg/60 p-3"
		>
			<div>
				<label htmlFor={nameId} className="mb-1 block text-xs text-ink-2">
					Tag name
				</label>
				<input
					id={nameId}
					value={name}
					onChange={(e) => setName(e.target.value)}
					maxLength={MAX_NAME}
					placeholder="e.g. $yourtag"
					autoComplete="off"
					className="min-h-11 w-full rounded-md border border-line-strong bg-bg px-3 text-sm text-ink placeholder:text-ink-2/60 focus:border-accent-2 focus:outline-none"
				/>
			</div>

			<div>
				<span className="mb-1 block text-xs text-ink-2">
					Image <span className="text-ink-2/70">(QR code or screenshot, optional)</span>
				</span>
				<div
					onDragOver={(e) => {
						e.preventDefault();
						setDragging(true);
					}}
					onDragLeave={() => setDragging(false)}
					onDrop={(e) => {
						e.preventDefault();
						setDragging(false);
						const f = e.dataTransfer.files?.[0];
						if (f) void pick(f);
					}}
					className={`relative overflow-hidden rounded-lg border transition-colors ${
						dragging
							? "border-accent-2 bg-accent-2/10"
							: shown
								? "border-line-strong bg-black/30"
								: "border-dashed border-line-strong hover:border-accent-2"
					}`}
				>
					{shown ? (
						<>
							<img
								src={shown}
								alt="Tag preview"
								className="mx-auto block max-h-44 w-full object-contain"
							/>
							<div className="absolute inset-x-0 bottom-0 flex justify-end gap-1.5 bg-gradient-to-t from-black/75 to-transparent p-2 pt-8">
								<button
									type="button"
									onClick={() => file.current?.click()}
									className="min-h-9 rounded-full bg-surface/90 px-3 text-xs font-semibold text-ink hover:bg-surface"
								>
									Replace
								</button>
								<button
									type="button"
									onClick={() => {
										setImage(null);
										setRemoveImage(true);
									}}
									className="min-h-9 rounded-full bg-surface/90 px-3 text-xs font-semibold text-error hover:bg-surface"
								>
									Remove
								</button>
							</div>
						</>
					) : (
						<button
							type="button"
							onClick={() => file.current?.click()}
							className="flex min-h-28 w-full flex-col items-center justify-center gap-1.5 px-3 py-5 text-center"
						>
							<span className="grid size-10 place-items-center rounded-full bg-surface text-accent-2">
								<ImageIcon className="size-5" />
							</span>
							<span className="text-sm font-semibold text-ink">
								Add an image
							</span>
							<span className="text-xs text-ink-2">
								Tap to choose, or drop one here
							</span>
						</button>
					)}
				</div>
			</div>
			<input
				ref={file}
				type="file"
				accept="image/*"
				tabIndex={-1}
				aria-hidden="true"
				className="sr-only"
				onChange={(e) => {
					const f = e.target.files?.[0];
					e.target.value = "";
					if (f) void pick(f);
				}}
			/>

			<div className="flex items-center gap-2">
				<button
					type="submit"
					disabled={!trimmed || !dirty || save.isPending}
					className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-accent px-5 text-sm font-semibold text-bg hover:bg-accent-hi disabled:opacity-50"
				>
					{save.isPending ? "Saving…" : tag ? "Save changes" : "Save tag"}
				</button>
				<button
					type="button"
					onClick={onDone}
					disabled={save.isPending}
					className="min-h-11 rounded-full px-4 text-sm text-ink-2 hover:text-ink disabled:opacity-50"
				>
					Cancel
				</button>
			</div>
			<p aria-live="polite" className="text-xs text-error empty:hidden">
				{error}
			</p>
		</form>
	);
}

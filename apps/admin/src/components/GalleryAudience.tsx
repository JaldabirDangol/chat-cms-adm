import { isApiError } from "@lqz/chat-core/api/client";
import {
	searchCustomers,
	setGalleryAudience,
} from "@lqz/chat-core/api/endpoints";
import {
	type CustomerSummary,
	type GalleryAudience,
	type GalleryPhoto,
	MAX_GALLERY_VIEWERS,
} from "@lqz/chat-core/api/schemas";
import { Avatar } from "@lqz/chat-ui/Avatar";
import {
	CheckIcon,
	EyeIcon,
	LockIcon,
	SearchIcon,
	XIcon,
} from "@lqz/chat-ui/icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { inboxKeys } from "#/lib/inboxQueries";
import { useInbox } from "./InboxProvider";

const errorText = (e: unknown) =>
	isApiError(e) && !e.isUnavailable
		? e.message
		: "Couldn’t reach the server. Try again.";

/** "Everyone" or "N customers": the photo's audience, as a button that opens the editor. */
export function audienceLabel(photo: GalleryPhoto): string {
	if (photo.audience === "all") return "Everyone";
	const n = photo.viewers?.length ?? 0;
	return n === 1 ? "1 customer" : `${n} customers`;
}

export function AudienceChip({
	photo,
	onClick,
}: {
	photo: GalleryPhoto;
	onClick: () => void;
}) {
	const limited = photo.audience === "selected";
	return (
		<button
			type="button"
			onClick={onClick}
			aria-label={`Who can see this photo: ${audienceLabel(photo)}. Change`}
			className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold backdrop-blur-sm transition-colors ${
				limited
					? "border-accent/60 bg-bg/85 text-accent hover:bg-bg"
					: "border-white/15 bg-black/55 text-ink hover:bg-black/75"
			}`}
		>
			{limited ? (
				<LockIcon className="size-3.5" />
			) : (
				<EyeIcon className="size-3.5" />
			)}
			{audienceLabel(photo)}
		</button>
	);
}

/**
 * Who can see a photo: all customers, or only the ones picked here (searched by name or
 * email). Saving replaces the list (docs/api/gallery-v1.md).
 */
export function AudienceDialog({
	photo,
	onClose,
	onSaved,
}: {
	photo: GalleryPhoto | null;
	onClose: () => void;
	onSaved: () => Promise<unknown>;
}) {
	const { user } = useInbox();
	const ref = useRef<HTMLDialogElement>(null);
	const titleId = useId();
	const searchId = useId();
	const [audience, setAudience] = useState<GalleryAudience>("all");
	const [picked, setPicked] = useState<CustomerSummary[]>([]);
	const [q, setQ] = useState("");
	const [debounced, setDebounced] = useState("");

	// Reset the form each time a photo is opened.
	useEffect(() => {
		const d = ref.current;
		if (!d) return;
		if (photo) {
			setAudience(photo.audience);
			setPicked(photo.viewers ?? []);
			setQ("");
			setDebounced("");
			if (!d.open) d.showModal();
		} else if (d.open) {
			d.close();
		}
	}, [photo]);

	useEffect(() => {
		const t = setTimeout(() => setDebounced(q.trim()), 250);
		return () => clearTimeout(t);
	}, [q]);

	const results = useQuery({
		queryKey: inboxKeys.customerSearch(user.id, debounced),
		queryFn: ({ signal }) => searchCustomers(debounced, signal),
		enabled: photo !== null && audience === "selected",
		staleTime: 30_000,
	});

	const save = useMutation({
		mutationFn: () => {
			if (!photo) throw new Error("no photo");
			return setGalleryAudience(
				photo.id,
				audience,
				picked.map((c) => c.id),
			);
		},
		onSuccess: async () => {
			await onSaved();
			onClose();
		},
	});

	const pickedIds = new Set(picked.map((c) => c.id));
	const toggle = (c: CustomerSummary) =>
		setPicked((p) =>
			pickedIds.has(c.id) ? p.filter((x) => x.id !== c.id) : [...p, c],
		);
	const full = picked.length >= MAX_GALLERY_VIEWERS;
	const invalid = audience === "selected" && picked.length === 0;

	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click is a mouse shortcut; Escape (onCancel) is the keyboard path
		<dialog
			ref={ref}
			aria-labelledby={titleId}
			onCancel={(e) => {
				e.preventDefault();
				if (!save.isPending) onClose();
			}}
			onClick={(e) => {
				if (e.target === e.currentTarget && !save.isPending) onClose();
			}}
			className="m-auto flex max-h-[min(40rem,calc(100dvh-2rem))] w-[min(30rem,calc(100%-2rem))] flex-col overflow-hidden rounded-xl border border-line-strong bg-surface p-0 text-ink shadow-2xl shadow-black/60 backdrop:bg-black/60 [&:not([open])]:hidden"
		>
			<form
				className="flex min-h-0 flex-1 flex-col"
				onSubmit={(e) => {
					e.preventDefault();
					if (!invalid) save.mutate();
				}}
			>
				<div className="p-6 pb-4">
					<h2
						id={titleId}
						className="font-display text-lg font-bold tracking-tight"
					>
						Who can see this photo?
					</h2>
					<fieldset className="mt-4 grid gap-2">
						<legend className="sr-only">Audience</legend>
						<AudienceOption
							checked={audience === "all"}
							onChange={() => setAudience("all")}
							icon={<EyeIcon />}
							title="All customers"
							text="Everyone signed in to the website sees it in the Gallery."
						/>
						<AudienceOption
							checked={audience === "selected"}
							onChange={() => setAudience("selected")}
							icon={<LockIcon />}
							title="Only selected customers"
							text="Nobody else sees it, or knows it exists."
						/>
					</fieldset>
				</div>

				{audience === "selected" && (
					<div className="flex min-h-0 flex-1 flex-col border-t border-line px-6 pt-4">
						{picked.length > 0 && (
							<ul
								aria-label="Selected customers"
								className="mb-3 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto"
							>
								{picked.map((c) => (
									<li key={c.id}>
										<button
											type="button"
											onClick={() => toggle(c)}
											aria-label={`Remove ${c.name}`}
											className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-accent/15 py-1 pr-2 pl-1 text-xs font-medium text-ink hover:bg-error/20"
										>
											<Avatar
												name={c.name}
												src={c.avatarUrl}
												className="size-6"
											/>
											<span className="max-w-32 truncate">{c.name}</span>
											<XIcon className="size-3.5 text-ink-2" />
										</button>
									</li>
								))}
							</ul>
						)}
						<label htmlFor={searchId} className="sr-only">
							Find customers by name or email
						</label>
						<div className="flex items-center gap-2 rounded-full border border-line-strong bg-bg px-3 focus-within:border-accent-2">
							<SearchIcon className="size-4 shrink-0 text-ink-2" />
							<input
								id={searchId}
								type="search"
								value={q}
								onChange={(e) => setQ(e.target.value)}
								placeholder="Find customers by name or email"
								maxLength={100}
								autoComplete="off"
								className="min-h-10 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-3 focus:outline-none"
							/>
						</div>
						<div className="pane-scroll -mx-2 mt-2 min-h-24 flex-1 overflow-y-auto pb-2">
							{results.isPending ? (
								<p className="px-2 py-3 text-sm text-ink-2">Searching…</p>
							) : results.isError ? (
								<p role="alert" className="px-2 py-3 text-sm text-error">
									{errorText(results.error)}
								</p>
							) : results.data.length === 0 ? (
								<p className="px-2 py-3 text-sm text-ink-2">
									{debounced
										? `No customer matches “${debounced}”.`
										: "No customers yet."}
								</p>
							) : (
								<ul aria-label="Customers">
									{results.data.map((c) => {
										const on = pickedIds.has(c.id);
										return (
											<li key={c.id}>
												<button
													type="button"
													aria-pressed={on}
													disabled={!on && full}
													onClick={() => toggle(c)}
													className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-surface-2 disabled:opacity-50"
												>
													<Avatar
														name={c.name}
														src={c.avatarUrl}
														className="size-8"
													/>
													<span className="min-w-0 flex-1">
														<span className="block truncate text-sm font-medium">
															{c.name}
														</span>
														<span className="block truncate text-xs text-ink-2">
															{c.email}
														</span>
													</span>
													<span
														className={`grid size-6 shrink-0 place-items-center rounded-full border ${on ? "border-accent bg-accent text-bg" : "border-line-strong"}`}
													>
														{on && <CheckIcon className="size-3.5" />}
													</span>
												</button>
											</li>
										);
									})}
								</ul>
							)}
						</div>
						{full && (
							<p className="pb-2 text-xs text-ink-2">
								Up to {MAX_GALLERY_VIEWERS} customers per photo.
							</p>
						)}
					</div>
				)}

				<div className="border-t border-line p-6 pt-4">
					{save.isError && (
						<p
							role="alert"
							className="mb-3 rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-sm"
						>
							{errorText(save.error)}
						</p>
					)}
					<div className="flex flex-wrap items-center justify-end gap-3">
						{invalid && (
							<p className="mr-auto text-xs text-ink-2">
								Pick at least one customer.
							</p>
						)}
						<button
							type="button"
							onClick={onClose}
							disabled={save.isPending}
							className="inline-flex min-h-11 items-center rounded-full border border-line-strong px-5 text-sm text-ink hover:border-ink-2 disabled:opacity-60"
						>
							Cancel
						</button>
						<button
							type="submit"
							disabled={save.isPending || invalid}
							className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-semibold text-bg hover:bg-accent-hi disabled:opacity-50"
						>
							{save.isPending ? "Saving…" : "Save"}
						</button>
					</div>
				</div>
			</form>
		</dialog>
	);
}

function AudienceOption({
	checked,
	onChange,
	icon,
	title,
	text,
}: {
	checked: boolean;
	onChange: () => void;
	icon: React.ReactNode;
	title: string;
	text: string;
}) {
	return (
		<label
			className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${checked ? "border-accent/60 bg-accent/[0.06]" : "border-line hover:border-line-strong"}`}
		>
			<input
				type="radio"
				name="audience"
				checked={checked}
				onChange={onChange}
				className="mt-1 accent-[var(--color-accent)]"
			/>
			<span className={checked ? "text-accent" : "text-ink-2"}>{icon}</span>
			<span className="min-w-0">
				<span className="block text-sm font-semibold">{title}</span>
				<span className="block text-xs leading-relaxed text-ink-2">{text}</span>
			</span>
		</label>
	);
}

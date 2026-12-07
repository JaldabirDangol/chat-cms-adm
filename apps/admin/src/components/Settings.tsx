import { isApiError } from "@lqz/chat-core/api/client";
import {
	getSettings,
	setChatRetention,
	setLiveWinsBanner,
} from "@lqz/chat-core/api/endpoints";
import {
	chatRetentionChoices,
	type Settings as SettingsData,
} from "@lqz/chat-core/api/schemas";
import {
	retentionLabel,
	shortensRetention,
} from "@lqz/chat-core/chat/retention";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { inboxKeys } from "#/lib/inboxQueries";
import { DevicesSection } from "./Devices";
import { useInbox } from "./InboxProvider";

type Months = SettingsData["chatRetentionMonths"];

const errorText = (e: unknown) =>
	isApiError(e) && !e.isUnavailable
		? e.message
		: "Couldn’t reach the server. Try again.";

/** Team-wide settings (docs/api/settings-v1.md). */
export function Settings() {
	const { user } = useInbox();
	const settings = useQuery({
		queryKey: inboxKeys.settings(user.id),
		queryFn: ({ signal }) => getSettings(signal),
	});

	return (
		<div className="pane-scroll min-h-0 flex-1 overflow-y-auto">
			<div className="enter mx-auto w-full max-w-3xl px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
				<header className="border-b border-line pb-6">
					<p className="label">Team</p>
					<h1 className="mt-2 font-display text-[clamp(1.75rem,3vw,2.25rem)] leading-tight font-bold tracking-tight">
						Settings
					</h1>
					<p className="mt-2 text-sm text-ink-2">
						These apply to every agent and every customer.
					</p>
				</header>

				{settings.isPending ? (
					<div aria-busy="true" className="skeleton mt-8 h-72 rounded-xl" />
				) : settings.isError ? (
					<div
						role="alert"
						className="mt-8 rounded-xl border border-line p-6 text-sm text-ink-2"
					>
						Couldn’t load the settings.{" "}
						<button
							type="button"
							onClick={() => void settings.refetch()}
							className="min-h-11 text-accent-2 hover:underline"
						>
							Retry
						</button>
					</div>
				) : (
					<>
						<LiveWinsSection current={settings.data} />
						<RetentionSection current={settings.data} />
						<DevicesSection />
					</>
				)}
			</div>
		</div>
	);
}

/** Website banner with the wins agents post on the Live page (docs/api/live-wins-v1.md). */
function LiveWinsSection({ current }: { current: SettingsData }) {
	const { user } = useInbox();
	const qc = useQueryClient();
	const headingId = useId();
	const descId = useId();
	const save = useMutation({
		mutationFn: setLiveWinsBanner,
		onSuccess: (s) => qc.setQueryData(inboxKeys.settings(user.id), s),
	});
	const on = save.isPending
		? (save.variables ?? current.liveWinsBanner)
		: current.liveWinsBanner;

	return (
		<section
			aria-labelledby={headingId}
			className="mt-8 border-b border-line pb-8"
		>
			<div className="flex items-start gap-6">
				<div className="min-w-0 flex-1">
					<h2
						id={headingId}
						className="font-display text-xl font-bold tracking-tight"
					>
						Live wins banner
					</h2>
					<p
						id={descId}
						className="mt-2 max-w-[60ch] text-sm leading-relaxed text-ink-2"
					>
						Shows who won how much on which game in a scrolling banner on every
						website page, and as a list in the customer app. Add and delete wins
						on the{" "}
						<Link
							to="/live"
							search={(prev) => ({ view: prev.view ?? "all" })}
							className="text-accent-2 hover:underline"
						>
							Live
						</Link>{" "}
						page. With no wins, nothing is shown.
					</p>
				</div>
				<button
					type="button"
					role="switch"
					aria-checked={on}
					aria-labelledby={headingId}
					aria-describedby={descId}
					disabled={save.isPending}
					onClick={() => {
						save.reset();
						save.mutate(!on);
					}}
					className={`relative mt-1 inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-2 disabled:opacity-60 ${
						on ? "border-accent bg-accent" : "border-line-strong bg-bg"
					}`}
				>
					<span
						aria-hidden="true"
						className={`size-6 rounded-full shadow transition-transform duration-200 ${
							on ? "translate-x-7 bg-bg" : "translate-x-1 bg-ink-2"
						}`}
					/>
				</button>
			</div>
			{save.isError && (
				<p
					role="alert"
					className="mt-4 rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-sm"
				>
					{errorText(save.error)}
				</p>
			)}
		</section>
	);
}

function RetentionSection({ current }: { current: SettingsData }) {
	const { user } = useInbox();
	const qc = useQueryClient();
	const [choice, setChoice] = useState<Months>(current.chatRetentionMonths);
	const [confirming, setConfirming] = useState(false);
	const headingId = useId();

	// Follow changes saved elsewhere (another agent) while nothing is being edited.
	useEffect(() => {
		setChoice(current.chatRetentionMonths);
	}, [current.chatRetentionMonths]);

	const save = useMutation({
		mutationFn: (months: Months) => setChatRetention(months),
		onSuccess: (s) => {
			qc.setQueryData(inboxKeys.settings(user.id), s);
			setConfirming(false);
		},
	});

	const changed = choice !== current.chatRetentionMonths;
	const submit = () => {
		save.reset();
		if (shortensRetention(current.chatRetentionMonths, choice)) {
			setConfirming(true);
		} else {
			save.mutate(choice);
		}
	};

	const options: Months[] = [null, ...chatRetentionChoices];

	return (
		<section aria-labelledby={headingId} className="mt-8">
			<h2
				id={headingId}
				className="font-display text-xl font-bold tracking-tight"
			>
				Delete old chat history
			</h2>
			<p className="mt-2 max-w-[60ch] text-sm leading-relaxed text-ink-2">
				Messages older than the limit are deleted for good, with their photos
				and files, in every chat at once. Conversations, customer accounts,
				notes and the Gallery are kept. Dashboard numbers for those months go
				down. Checked every hour.
			</p>

			<fieldset className="mt-6">
				<legend className="sr-only">Keep chat history for</legend>
				<div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
					{options.map((m) => {
						const on = choice === m;
						return (
							<label
								key={m ?? "off"}
								className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border px-3 text-center text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent-2 ${
									on
										? "border-accent bg-accent/10 font-semibold text-accent"
										: "border-line text-ink-2 hover:border-line-strong hover:text-ink"
								}`}
							>
								<input
									type="radio"
									name="retention"
									className="sr-only"
									checked={on}
									onChange={() => {
										setChoice(m);
										setConfirming(false);
									}}
								/>
								{m === null ? "Keep forever" : retentionLabel(m)}
							</label>
						);
					})}
				</div>
			</fieldset>

			<div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
				<button
					type="button"
					onClick={submit}
					disabled={!changed || save.isPending}
					className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-semibold text-bg hover:bg-accent-hi disabled:opacity-50"
				>
					{save.isPending && !confirming ? "Saving…" : "Save"}
				</button>
				<p className="text-xs text-ink-2">
					{current.chatRetentionMonths === null
						? "Now: chat history is kept forever."
						: `Now: messages older than ${retentionLabel(current.chatRetentionMonths)} are deleted.`}
					{current.updatedBy && current.updatedAt && (
						<>
							{" "}
							Last changed by {current.updatedBy.name},{" "}
							{new Date(current.updatedAt).toLocaleString()}.
						</>
					)}
				</p>
			</div>

			{save.isError && !confirming && (
				<p
					role="alert"
					className="mt-4 rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-sm"
				>
					{errorText(save.error)}
				</p>
			)}

			{confirming && choice !== null && (
				<ConfirmRetention
					months={choice}
					busy={save.isPending}
					error={save.isError ? errorText(save.error) : null}
					onConfirm={() => save.mutate(choice)}
					onCancel={() => setConfirming(false)}
				/>
			)}
		</section>
	);
}

/** Turning deletion on (or shortening it) is permanent: the agent types the period to confirm. */
function ConfirmRetention({
	months,
	busy,
	error,
	onConfirm,
	onCancel,
}: {
	months: number;
	busy: boolean;
	error: string | null;
	onConfirm: () => void;
	onCancel: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const inputId = useId();
	const [typed, setTyped] = useState("");
	const phrase = retentionLabel(months);
	const ok = typed.trim().toLowerCase() === phrase;

	useEffect(() => {
		const d = ref.current;
		if (d && !d.open) d.showModal();
		return () => d?.close();
	}, []);

	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click is a mouse shortcut; Escape (onCancel) is the keyboard path
		<dialog
			ref={ref}
			onCancel={(e) => {
				e.preventDefault();
				if (!busy) onCancel();
			}}
			onClick={(e) => {
				if (e.target === e.currentTarget && !busy) onCancel();
			}}
			className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-xl border border-line-strong bg-surface p-0 text-ink shadow-2xl shadow-black/60 backdrop:bg-black/60"
		>
			<form
				className="p-6"
				onSubmit={(e) => {
					e.preventDefault();
					if (ok && !busy) onConfirm();
				}}
			>
				<h2 className="font-display text-lg font-bold tracking-tight">
					Delete chat history older than {phrase}?
				</h2>
				<p className="mt-2 text-sm leading-relaxed text-ink-2">
					Within the hour, every message older than {phrase} is deleted for
					good, with its photos and files, in all chats. This can’t be undone.
				</p>
				<label htmlFor={inputId} className="mt-5 block text-sm text-ink">
					Type <strong className="font-semibold text-accent">{phrase}</strong>{" "}
					to confirm
				</label>
				<input
					id={inputId}
					value={typed}
					onChange={(e) => setTyped(e.target.value)}
					autoComplete="off"
					className="mt-2 min-h-11 w-full rounded-lg border border-line-strong bg-bg px-3 text-sm text-ink focus:border-accent-2 focus:outline-none"
				/>
				{error && (
					<p
						role="alert"
						className="mt-4 rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-sm"
					>
						{error}
					</p>
				)}
				<div className="mt-6 flex flex-wrap justify-end gap-3">
					<button
						type="button"
						onClick={onCancel}
						disabled={busy}
						className="inline-flex min-h-11 items-center rounded-full border border-line-strong px-5 text-sm text-ink hover:border-ink-2 disabled:opacity-60"
					>
						Cancel
					</button>
					<button
						type="submit"
						disabled={!ok || busy}
						className="inline-flex min-h-11 items-center rounded-full bg-error px-5 text-sm font-semibold text-bg hover:bg-[#ff95a3] disabled:opacity-50"
					>
						{busy ? "Saving…" : "Turn on deletion"}
					</button>
				</div>
			</form>
		</dialog>
	);
}

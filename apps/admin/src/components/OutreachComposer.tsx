import {
	createMessageTemplate,
	deleteMessageTemplate,
	listMessageTemplates,
	sendOutreach,
	updateMessageTemplate,
} from "@lqz/chat-core/api/endpoints";
import type {
	MessageTemplate,
	OutreachChannel,
	OutreachResult,
	QuietCustomer,
} from "@lqz/chat-core/api/schemas";
import { fillName } from "@lqz/chat-core/chat/outreach";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { inboxKeys } from "#/lib/inboxQueries";

const MAX_BODY = 4000;
const MAX_SUBJECT = 150;
const MAX_TITLE = 60;

const input =
	"min-h-11 w-full rounded-lg border border-line-strong bg-bg px-3 text-sm text-ink focus:border-accent-2 focus:outline-none";
const quiet =
	"inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 text-sm text-ink hover:border-ink-2 disabled:opacity-60";

/** Write and send a chat message or email to the picked quiet players (docs/api/outreach-v1.md). */
export function OutreachComposer({
	uid,
	open,
	channel,
	recipients,
	onSent,
	onCancel,
}: {
	uid: string;
	/** The dialog stays mounted while closed, so a draft survives picking players. */
	open: boolean;
	channel: OutreachChannel;
	recipients: QuietCustomer[];
	onSent: (results: OutreachResult[]) => void;
	onCancel: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const ids = {
		template: useId(),
		subject: useId(),
		body: useId(),
		title: useId(),
	};
	const qc = useQueryClient();
	const templates = useQuery({
		queryKey: inboxKeys.templates(uid),
		queryFn: ({ signal }) => listMessageTemplates(signal),
		staleTime: 60_000,
	});
	const [templateId, setTemplateId] = useState("");
	const [subject, setSubject] = useState("");
	const [body, setBody] = useState("");
	const [saveNew, setSaveNew] = useState(false);
	const [title, setTitle] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const chosen = templates.data?.find((t) => t.id === templateId) ?? null;
	const changed =
		chosen !== null &&
		(chosen.body !== body.trim() || (chosen.subject ?? "") !== subject.trim());
	const isEmail = channel === "email";
	const none = recipients.length === 0;
	const ready =
		!none &&
		body.trim().length > 0 &&
		(!isEmail || subject.trim().length > 0) &&
		(!saveNew || title.trim().length > 0);

	useEffect(() => {
		const d = ref.current;
		if (!d) return;
		if (open && !d.open) d.showModal();
		if (!open && d.open) d.close();
	}, [open]);

	const refreshTemplates = () =>
		qc.invalidateQueries({ queryKey: inboxKeys.templates(uid) });
	const fail = (e: unknown) =>
		setError(e instanceof Error ? e.message : "Something went wrong.");

	const send = useMutation({
		mutationFn: async () => {
			if (saveNew) {
				await createMessageTemplate({
					title: title.trim(),
					subject: subject.trim() || null,
					body,
				});
				void refreshTemplates();
			}
			return sendOutreach({
				channel,
				customerIds: recipients.map((r) => r.id),
				subject: isEmail ? subject : null,
				body,
			});
		},
		onSuccess: (results) => {
			setBody("");
			setSubject("");
			setTemplateId("");
			setSaveNew(false);
			setTitle("");
			setNotice(null);
			onSent(results);
		},
		onError: fail,
	});
	const update = useMutation({
		mutationFn: (t: MessageTemplate) =>
			updateMessageTemplate(t.id, {
				title: t.title,
				subject: subject.trim() || null,
				body,
			}),
		onSuccess: (t) => {
			setNotice(`Saved changes to “${t.title}”.`);
			void refreshTemplates();
		},
		onError: fail,
	});
	const remove = useMutation({
		mutationFn: (t: MessageTemplate) => deleteMessageTemplate(t.id),
		onSuccess: () => {
			setTemplateId("");
			setNotice("Saved message deleted.");
			void refreshTemplates();
		},
		onError: fail,
	});
	const busy = send.isPending || update.isPending || remove.isPending;
	const first = recipients[0];
	const names =
		recipients.length <= 3
			? recipients.map((r) => r.name).join(", ")
			: `${recipients
					.slice(0, 2)
					.map((r) => r.name)
					.join(", ")} and ${recipients.length - 2} more`;

	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click is a mouse shortcut; Escape (onCancel) is the keyboard path
		<dialog
			ref={ref}
			aria-labelledby={`${ids.body}-h`}
			onCancel={(e) => {
				e.preventDefault();
				if (!busy) onCancel();
			}}
			onClick={(e) => {
				if (e.target === e.currentTarget && !busy) onCancel();
			}}
			className="m-auto max-h-[calc(100dvh-2rem)] w-[min(38rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-line-strong bg-surface p-0 text-ink shadow-2xl shadow-black/60 backdrop:bg-black/60"
		>
			<form
				className="p-6"
				onSubmit={(e) => {
					e.preventDefault();
					setError(null);
					if (ready && !busy) send.mutate();
				}}
			>
				<h2
					id={`${ids.body}-h`}
					className="font-display text-lg font-bold tracking-tight"
				>
					{none
						? isEmail
							? "Write an email"
							: "Write a message"
						: `${isEmail ? "Email" : "Message"} ${recipients.length} ${
								recipients.length === 1 ? "player" : "players"
							}`}
				</h2>
				<p className="mt-1 text-sm text-ink-2">
					{none
						? "No players picked yet. Write your text, close this, tick players on the list, then open it again: your text is kept."
						: `To ${names}`}
				</p>
				<p className="mt-3 text-sm leading-relaxed text-ink-2">
					{isEmail
						? "Each player gets their own email from the support address, with a link to stop these emails."
						: "Each player gets it in their chat, as a reply from the team. App users get a notification."}
				</p>

				<div className="mt-5">
					<label htmlFor={ids.template} className="block text-sm">
						Saved message
					</label>
					<div className="mt-2 flex flex-wrap gap-2">
						<select
							id={ids.template}
							value={templateId}
							disabled={templates.isPending || busy}
							onChange={(e) => {
								const t = templates.data?.find((x) => x.id === e.target.value);
								setTemplateId(e.target.value);
								setNotice(null);
								if (t) {
									setBody(t.body);
									setSubject(t.subject ?? "");
								}
							}}
							className={`${input} flex-1`}
						>
							<option value="">
								{templates.isError
									? "Couldn’t load saved messages"
									: templates.data?.length === 0
										? "None yet: tick “Save” below to keep one"
										: "Write a new one"}
							</option>
							{templates.data?.map((t) => (
								<option key={t.id} value={t.id}>
									{t.title}
								</option>
							))}
						</select>
						{chosen && changed && (
							<button
								type="button"
								disabled={busy || !body.trim()}
								onClick={() => update.mutate(chosen)}
								className={quiet}
							>
								{update.isPending ? "Saving…" : "Save changes"}
							</button>
						)}
						{chosen && (
							<button
								type="button"
								disabled={busy}
								onClick={() => {
									if (
										window.confirm(
											`Delete the saved message “${chosen.title}”?`,
										)
									)
										remove.mutate(chosen);
								}}
								className={`${quiet} text-error`}
							>
								Delete
							</button>
						)}
					</div>
				</div>

				{isEmail && (
					<div className="mt-4">
						<label htmlFor={ids.subject} className="block text-sm">
							Subject
						</label>
						<input
							id={ids.subject}
							value={subject}
							maxLength={MAX_SUBJECT}
							onChange={(e) => setSubject(e.target.value)}
							autoComplete="off"
							className={`${input} mt-2`}
						/>
					</div>
				)}

				<div className="mt-4">
					<div className="flex items-baseline justify-between gap-3">
						<label htmlFor={ids.body} className="block text-sm">
							Message
						</label>
						<span className="text-xs text-ink-2 tabular-nums">
							{body.length} / {MAX_BODY}
						</span>
					</div>
					<textarea
						id={ids.body}
						value={body}
						rows={6}
						maxLength={MAX_BODY}
						onChange={(e) => setBody(e.target.value)}
						aria-describedby={`${ids.body}-hint`}
						className={`${input} mt-2 py-2 leading-relaxed`}
					/>
					<p id={`${ids.body}-hint`} className="mt-1 text-xs text-ink-2">
						Type <code className="text-accent">{"{name}"}</code> where the
						player’s name should go.
					</p>
				</div>

				{first && body.includes("{name}") && (
					<div className="mt-4 rounded-lg border border-line bg-bg p-3 text-sm">
						<p className="label">Preview for {first.name}</p>
						{isEmail && subject && (
							<p className="mt-2 font-semibold">
								{fillName(subject, first.name)}
							</p>
						)}
						<p className="mt-1 whitespace-pre-wrap text-ink-2">
							{fillName(body, first.name)}
						</p>
					</div>
				)}

				<div className="mt-4">
					<label className="flex min-h-11 items-center gap-2.5 text-sm">
						<input
							type="checkbox"
							checked={saveNew}
							onChange={(e) => setSaveNew(e.target.checked)}
							className="size-4 accent-[var(--color-accent)]"
						/>
						Save as a new saved message
					</label>
					{saveNew && (
						<div className="mt-1">
							<label htmlFor={ids.title} className="sr-only">
								Name of the saved message
							</label>
							<input
								id={ids.title}
								value={title}
								maxLength={MAX_TITLE}
								placeholder="Name, e.g. “We miss you”"
								onChange={(e) => setTitle(e.target.value)}
								autoComplete="off"
								className={input}
							/>
						</div>
					)}
				</div>

				{notice && (
					<p aria-live="polite" className="mt-4 text-sm text-ink-2">
						{notice}
					</p>
				)}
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
						Close
					</button>
					<button
						type="submit"
						disabled={!ready || busy}
						className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-semibold text-bg hover:bg-accent/90 disabled:opacity-50"
					>
						{send.isPending
							? "Sending…"
							: none
								? "Pick players to send"
								: isEmail
									? `Send ${recipients.length === 1 ? "email" : `${recipients.length} emails`}`
									: `Send to ${recipients.length === 1 ? "1 player" : `${recipients.length} players`}`}
					</button>
				</div>
			</form>
		</dialog>
	);
}

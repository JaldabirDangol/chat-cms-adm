import { isApiError } from "@lqz/chat-core/api/client";
import { setCustomerNotes } from "@lqz/chat-core/api/endpoints";
import {
	type CustomerProfile,
	MAX_NICKNAME_LENGTH,
	MAX_NOTE_LENGTH,
	type CustomerNotes as Notes,
} from "@lqz/chat-core/api/schemas";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { patchConversation } from "#/lib/inboxCache";
import { inboxKeys } from "#/lib/inboxQueries";
import { useInbox } from "./InboxProvider";
import { ScamAlertControl } from "./ScamAlert";

const whenFmt = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});

type Patch = { nickname?: string | null; agentNote?: string | null };

/**
 * Nickname and team note (agents only, never shown to the customer) and the
 * customer's own note (read-only here). docs/api/notes-v1.md
 */
export function CustomerNotes({
	customerId,
	conversationId,
	notes,
}: {
	customerId: string;
	conversationId: string;
	notes: Notes;
}) {
	const { user } = useInbox();
	const qc = useQueryClient();
	const save = useMutation({
		mutationFn: (patch: Patch) => setCustomerNotes(customerId, patch),
		onSuccess: (next) => {
			qc.setQueryData<CustomerProfile>(
				inboxKeys.customer(user.id, customerId),
				(p) => (p ? { ...p, notes: next } : p),
			);
			patchConversation(qc, user.id, conversationId, (c) => ({
				...c,
				customer: { ...c.customer, nickname: next.nickname },
			}));
		},
	});
	const error =
		save.error && isApiError(save.error)
			? save.error.message
			: save.error
				? "Couldn’t save. Try again."
				: null;

	return (
		<>
			<div className="mb-4">
				<ScamAlertControl
					customerId={customerId}
					conversationId={conversationId}
					alert={notes.scamAlert}
				/>
			</div>
			<NicknameField
				value={notes.nickname}
				saving={save.isPending && save.variables?.nickname !== undefined}
				onSave={(nickname) => save.mutateAsync({ nickname })}
			/>
			<TeamNote
				notes={notes}
				myId={user.id}
				saving={save.isPending && save.variables?.agentNote !== undefined}
				onSave={(agentNote) => save.mutateAsync({ agentNote })}
			/>
			{error && (
				<p role="alert" className="mt-2 text-xs text-error">
					{error}
				</p>
			)}
			<div className="mt-5">
				<p className="label mb-2">Customer’s note</p>
				{notes.customerNote ? (
					<>
						<p className="rounded-md border border-line bg-bg-2 px-3 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
							{notes.customerNote}
						</p>
						{notes.customerNoteUpdatedAt && (
							<p className="mt-1.5 tabular-nums text-[0.6875rem] text-ink-2">
								Written by the customer ·{" "}
								{whenFmt.format(new Date(notes.customerNoteUpdatedAt))}
							</p>
						)}
					</>
				) : (
					<p className="text-sm text-ink-2">
						The customer hasn’t written a note. They can add one from the chat
						on the website.
					</p>
				)}
			</div>
		</>
	);
}

function NicknameField({
	value,
	saving,
	onSave,
}: {
	value: string | null;
	saving: boolean;
	onSave: (v: string | null) => Promise<unknown>;
}) {
	const [editing, setEditing] = useState(false);
	const [draft, setDraft] = useState(value ?? "");
	const input = useRef<HTMLInputElement>(null);
	const id = useId();

	useEffect(() => {
		if (editing) input.current?.select();
	}, [editing]);

	const submit = async (e: FormEvent) => {
		e.preventDefault();
		const next = draft.trim();
		if (next === (value ?? "")) {
			setEditing(false);
			return;
		}
		try {
			await onSave(next || null);
			setEditing(false);
		} catch {
			// error shown below the section
		}
	};

	if (!editing) {
		return (
			<div className="grid grid-cols-[7.5rem_1fr] items-center gap-3 text-sm">
				<span className="text-ink-2">Nickname</span>
				<button
					type="button"
					onClick={() => {
						setDraft(value ?? "");
						setEditing(true);
					}}
					className="min-h-9 min-w-0 truncate rounded-md text-left text-ink hover:text-accent-2"
					title="Only your team sees nicknames"
				>
					{value ?? <span className="text-accent-2">Add nickname</span>}
				</button>
			</div>
		);
	}
	return (
		<form onSubmit={submit} className="space-y-2">
			<label htmlFor={id} className="block text-sm text-ink-2">
				Nickname <span className="text-ink-2/70">(team only)</span>
			</label>
			<input
				id={id}
				ref={input}
				value={draft}
				maxLength={MAX_NICKNAME_LENGTH}
				onChange={(e) => setDraft(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Escape") {
						e.stopPropagation();
						setEditing(false);
					}
				}}
				placeholder="e.g. VIP Ann"
				className="block min-h-10 w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-2/60 focus:border-accent-2 focus:outline-none"
			/>
			<div className="flex gap-2">
				<button
					type="submit"
					disabled={saving}
					className="min-h-9 rounded-md bg-accent px-3 text-sm font-medium text-bg hover:bg-accent-hi disabled:opacity-60"
				>
					{saving ? "Saving…" : "Save"}
				</button>
				<button
					type="button"
					onClick={() => setEditing(false)}
					className="min-h-9 rounded-md px-3 text-sm text-ink-2 hover:text-ink"
				>
					Cancel
				</button>
			</div>
		</form>
	);
}

function TeamNote({
	notes,
	myId,
	saving,
	onSave,
}: {
	notes: Notes;
	myId: string;
	saving: boolean;
	onSave: (v: string | null) => Promise<unknown>;
}) {
	const saved = notes.agentNote ?? "";
	const [draft, setDraft] = useState(saved);
	const [justSaved, setJustSaved] = useState(false);
	const dirty = draft.trim() !== saved;
	const id = useId();

	const dirtyRef = useRef(dirty);
	dirtyRef.current = dirty;
	// Another agent saved: take their version unless we're mid-edit.
	const lastSaved = useRef(saved);
	useEffect(() => {
		if (saved === lastSaved.current) return;
		lastSaved.current = saved;
		setDraft((d) => (d.trim() === saved || !dirtyRef.current ? saved : d));
	}, [saved]);

	const submit = async (e: FormEvent) => {
		e.preventDefault();
		if (!dirty) return;
		try {
			await onSave(draft.trim() || null);
			setJustSaved(true);
			setTimeout(() => setJustSaved(false), 2000);
		} catch {
			// error shown below the section
		}
	};

	const by = notes.agentNoteUpdatedBy;
	return (
		<form onSubmit={submit} className="mt-4">
			<label
				htmlFor={id}
				className="label mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
			>
				<span className="whitespace-nowrap">Team note</span>
				<span className="font-sans text-[0.6875rem] tracking-normal text-ink-2/80 normal-case">
					private — the customer never sees it
				</span>
			</label>
			<textarea
				id={id}
				value={draft}
				maxLength={MAX_NOTE_LENGTH}
				rows={4}
				onChange={(e) => setDraft(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
						e.preventDefault();
						void submit(e);
					}
				}}
				placeholder="Anything the team should know about this customer"
				className="block w-full resize-y rounded-md border border-line-strong bg-surface px-3 py-2 text-sm leading-relaxed text-ink placeholder:text-ink-2/60 focus:border-accent-2 focus:outline-none"
			/>
			<div className="mt-2 flex items-center justify-between gap-3">
				<p className="min-w-0 truncate tabular-nums text-[0.6875rem] text-ink-2">
					{justSaved
						? "Saved"
						: by && notes.agentNoteUpdatedAt
							? `${by.id === myId ? "You" : by.name} · ${whenFmt.format(new Date(notes.agentNoteUpdatedAt))}`
							: `${draft.length} / ${MAX_NOTE_LENGTH}`}
				</p>
				<button
					type="submit"
					disabled={!dirty || saving}
					className="min-h-9 shrink-0 rounded-md border border-line-strong px-3 text-sm text-ink transition-colors hover:border-ink-2 disabled:opacity-50"
				>
					{saving ? "Saving…" : "Save note"}
				</button>
			</div>
		</form>
	);
}

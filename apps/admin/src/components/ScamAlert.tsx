import { isApiError } from "@lqz/chat-core/api/client";
import { setScamAlert } from "@lqz/chat-core/api/endpoints";
import {
	type CustomerProfile,
	MAX_SCAM_REASON_LENGTH,
	type ScamAlert,
} from "@lqz/chat-core/api/schemas";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { patchConversation } from "#/lib/inboxCache";
import { inboxKeys } from "#/lib/inboxQueries";
import { useInbox } from "./InboxProvider";

const whenFmt = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});

/** Small text badge next to a flagged customer's name (not colour alone). */
export function ScamBadge() {
	return (
		<span className="ml-1.5 inline-block rounded-sm border border-error/60 px-1 align-middle tabular-nums text-[0.5625rem] leading-4 font-semibold tracking-wider text-error">
			SCAM
		</span>
	);
}

/** Classes for a customer's name: red when flagged as a scammer. */
export const scamName = (flagged: boolean) => (flagged ? "text-error" : "");

/** Red strip under the conversation header (agents only). */
export function ScamBanner({ alert }: { alert: ScamAlert | null | undefined }) {
	return (
		<p
			role="note"
			className="slide-down flex items-start gap-2 border-b border-error/40 bg-error/10 px-4 py-2 text-sm text-ink"
		>
			<span className="mt-0.5 shrink-0 tabular-nums text-[0.6875rem] font-semibold tracking-wider text-error">
				SCAM ALERT
			</span>
			<span className="min-w-0 [overflow-wrap:anywhere]">
				{alert?.reason ??
					"The team flagged this customer as a scammer. Check before you send anything."}
			</span>
		</p>
	);
}

/**
 * Flag / unflag the customer as a scammer, with an optional reason.
 * Agents only; the customer never sees it (docs/api/notes-v1.md).
 */
export function ScamAlertControl({
	customerId,
	conversationId,
	alert,
}: {
	customerId: string;
	conversationId: string;
	alert: ScamAlert | null;
}) {
	const { user } = useInbox();
	const qc = useQueryClient();
	const [editing, setEditing] = useState(false);
	const [reason, setReason] = useState("");
	const id = useId();
	const save = useMutation({
		mutationFn: (v: { flagged: boolean; reason?: string | null }) =>
			setScamAlert(customerId, v.flagged, v.reason),
		onSuccess: (notes) => {
			qc.setQueryData<CustomerProfile>(
				inboxKeys.customer(user.id, customerId),
				(p) => (p ? { ...p, notes } : p),
			);
			patchConversation(qc, user.id, conversationId, (c) => ({
				...c,
				customer: { ...c.customer, scamAlert: notes.scamAlert !== null },
			}));
			setEditing(false);
		},
	});
	const error = save.error
		? isApiError(save.error)
			? save.error.message
			: "Couldn’t save. Try again."
		: null;

	const start = () => {
		setReason(alert?.reason ?? "");
		save.reset();
		setEditing(true);
	};
	const submit = (e: FormEvent) => {
		e.preventDefault();
		save.mutate({ flagged: true, reason: reason.trim() || null });
	};

	if (editing) {
		return (
			<form
				onSubmit={submit}
				className="view-in rounded-md border border-error/50 bg-error/10 p-3"
			>
				<label htmlFor={id} className="mb-2 block text-sm text-ink">
					{alert ? "Scam alert reason" : "Mark as scammer"}
					<span className="mt-0.5 block text-xs text-ink-2">
						Only the team sees this. Their name turns red in the inbox.
					</span>
				</label>
				<textarea
					id={id}
					value={reason}
					rows={3}
					maxLength={MAX_SCAM_REASON_LENGTH}
					onChange={(e) => setReason(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Escape") {
							e.stopPropagation();
							setEditing(false);
						}
					}}
					placeholder="Reason (optional) — e.g. fake payment screenshot"
					className="block w-full resize-y rounded-md border border-line-strong bg-surface px-3 py-2 text-sm leading-relaxed text-ink placeholder:text-ink-2/60 focus:border-error focus:outline-none"
				/>
				{error && (
					<p role="alert" className="mt-2 text-xs text-error">
						{error}
					</p>
				)}
				<div className="mt-2 flex gap-2">
					<button
						type="submit"
						disabled={save.isPending}
						className="min-h-9 rounded-md bg-error px-3 text-sm font-medium text-bg hover:opacity-90 disabled:opacity-60"
					>
						{save.isPending
							? "Saving…"
							: alert
								? "Save reason"
								: "Mark as scammer"}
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

	if (!alert) {
		return (
			<button
				type="button"
				onClick={start}
				className="inline-flex min-h-9 items-center gap-2 rounded-md border border-line-strong px-3 text-sm text-ink-2 transition-colors hover:border-error/60 hover:text-error"
			>
				<span aria-hidden="true" className="size-1.5 rounded-full bg-error" />
				Mark as scammer
			</button>
		);
	}

	const by = alert.flaggedBy;
	return (
		<div className="alert-in rounded-md border border-error/50 bg-error/10 p-3">
			<p className="tabular-nums text-[0.6875rem] font-semibold tracking-wider text-error">
				SCAM ALERT
			</p>
			<p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
				{alert.reason ?? <span className="text-ink-2">No reason given.</span>}
			</p>
			<p className="mt-1.5 tabular-nums text-[0.6875rem] text-ink-2">
				{by ? (by.id === user.id ? "You" : by.name) : "An agent"} ·{" "}
				{whenFmt.format(new Date(alert.flaggedAt))}
			</p>
			{error && (
				<p role="alert" className="mt-2 text-xs text-error">
					{error}
				</p>
			)}
			<div className="mt-2 flex gap-2">
				<button
					type="button"
					onClick={start}
					className="min-h-9 rounded-md px-2 text-sm text-ink-2 hover:text-ink"
				>
					Edit reason
				</button>
				<button
					type="button"
					disabled={save.isPending}
					onClick={() => save.mutate({ flagged: false })}
					className="min-h-9 rounded-md px-2 text-sm text-ink-2 hover:text-ink disabled:opacity-60"
				>
					{save.isPending ? "Removing…" : "Remove alert"}
				</button>
			</div>
		</div>
	);
}

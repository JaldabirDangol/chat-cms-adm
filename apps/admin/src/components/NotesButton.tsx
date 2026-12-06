import type { Conversation } from "@lqz/chat-core/api/schemas";
import { NoteIcon } from "@lqz/chat-ui/icons";
import { useOutsideClose } from "@lqz/chat-ui/popover";
import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { customerQuery } from "#/lib/inboxQueries";
import { CustomerNotes } from "./CustomerNotes";
import { useInbox } from "./InboxProvider";

/**
 * Notes in the conversation header: nickname, private team note and the
 * customer's own note, without opening the customer panel. A dot shows when
 * any note exists.
 */
export function NotesButton({ conversation }: { conversation: Conversation }) {
	const { user } = useInbox();
	const c = conversation.customer;
	const [open, setOpen] = useState(false);
	const id = useId();
	const button = useRef<HTMLButtonElement>(null);
	const profile = useQuery(customerQuery(user.id, c.id));
	const notes = profile.data?.notes;
	const hasNote = Boolean(notes?.agentNote || notes?.customerNote);
	const close = (refocus: boolean) => {
		setOpen(false);
		if (refocus) button.current?.focus();
	};
	const ref = useOutsideClose(open, () => close(false));

	return (
		<div ref={ref} className="relative">
			<button
				ref={button}
				type="button"
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-controls={id}
				onClick={() => setOpen((v) => !v)}
				title={
					hasNote ? "Notes (this customer has notes)" : "Nickname and notes"
				}
				className="relative inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md text-sm text-ink transition-colors hover:bg-surface sm:border sm:border-line-strong sm:px-2.5 sm:hover:border-ink-2 sm:hover:bg-transparent"
			>
				<NoteIcon className="size-4 text-ink-2" />
				<span className="hidden sm:inline">Note</span>
				{hasNote && (
					<span className="absolute top-2 right-2 size-2.5 sm:-top-1 sm:-right-1 rounded-full border-2 border-bg bg-accent">
						<span className="sr-only"> (has notes)</span>
					</span>
				)}
			</button>
			{open && (
				<div
					id={id}
					role="dialog"
					aria-label={`Notes for ${c.nickname ?? c.name}`}
					onKeyDown={(e) => {
						if (e.key === "Escape") {
							e.preventDefault();
							close(true);
						}
					}}
					// Phones: pinned to the screen under the header (the button isn't at the right
					// edge, so a panel anchored to it ran off the left side). sm+: under the button.
					className="pop-in fixed inset-x-3 top-[3.75rem] z-40 max-h-[calc(100dvh-4.5rem)] overflow-y-auto rounded-md border border-line-strong bg-surface p-4 shadow-2xl shadow-black/50 sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:max-h-[min(36rem,calc(100dvh-6rem))] sm:w-[22rem]"
				>
					{profile.isPending ? (
						<div aria-busy="true" className="space-y-3">
							<div className="skeleton h-4 rounded-sm" />
							<div className="skeleton h-24 rounded-sm" />
						</div>
					) : profile.isError ? (
						<p role="alert" className="text-sm text-ink-2">
							Couldn’t load notes.{" "}
							<button
								type="button"
								onClick={() => void profile.refetch()}
								className="min-h-11 text-accent-2 hover:underline"
							>
								Retry
							</button>
						</p>
					) : (
						<CustomerNotes
							customerId={c.id}
							conversationId={conversation.id}
							notes={profile.data.notes}
						/>
					)}
				</div>
			)}
		</div>
	);
}

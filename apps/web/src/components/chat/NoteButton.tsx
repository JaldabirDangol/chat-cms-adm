import { myNoteQuery } from "@lqz/chat-core/chat/queries";
import { NoteIcon } from "@lqz/chat-ui/icons";
import { useOutsideClose } from "@lqz/chat-ui/popover";
import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { YourNote } from "./YourNote";

/**
 * The customer's note for the team, from the chat header (like the inbox's
 * Note button). A dot shows when a note is saved.
 */
export function NoteButton({ userId }: { userId: string }) {
	const [open, setOpen] = useState(false);
	const id = useId();
	const button = useRef<HTMLButtonElement>(null);
	const note = useQuery(myNoteQuery(userId));
	const hasNote = Boolean(note.data?.note);
	const close = (refocus: boolean) => {
		setOpen(false);
		if (refocus) button.current?.focus();
	};
	const ref = useOutsideClose(open, () => close(false));

	return (
		<div ref={ref} className="relative shrink-0">
			<button
				ref={button}
				type="button"
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-controls={id}
				onClick={() => setOpen((v) => !v)}
				title={hasNote ? "Your note for the team" : "Add a note for the team"}
				className="relative inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md text-sm text-ink-2 transition-colors hover:bg-surface hover:text-ink sm:border sm:border-line-strong sm:px-2.5 sm:text-ink sm:hover:border-ink-2 sm:hover:bg-transparent"
			>
				<NoteIcon className="size-5 sm:size-4 sm:text-ink-2" />
				<span className="sr-only sm:not-sr-only">Note</span>
				{hasNote && (
					<span className="absolute top-1.5 right-1.5 size-2.5 rounded-full border-2 border-bg bg-accent sm:-top-1 sm:-right-1">
						<span className="sr-only"> (saved)</span>
					</span>
				)}
			</button>
			{open && (
				<div
					id={id}
					role="dialog"
					aria-label="Note for the team"
					onKeyDown={(e) => {
						if (e.key === "Escape") {
							e.preventDefault();
							close(true);
						}
					}}
					className="pop-in absolute top-full right-0 z-40 mt-2 w-[min(22rem,calc(100vw-1.5rem))] rounded-md border border-line-strong bg-surface p-4 shadow-2xl shadow-black/50"
				>
					<p className="label mb-2">Note for the team</p>
					<YourNote userId={userId} />
				</div>
			)}
		</div>
	);
}

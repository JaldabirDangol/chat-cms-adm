import { isApiError } from "@lqz/chat-core/api/client";
import { setMyNote } from "@lqz/chat-core/api/endpoints";
import { type CustomerNote, MAX_NOTE_LENGTH } from "@lqz/chat-core/api/schemas";
import { chatKeys, myNoteQuery } from "@lqz/chat-core/chat/queries";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useState } from "react";

/**
 * The customer's note for the team (game ID, server, best time to reach
 * them…). The team sees it next to the conversation. Their own team notes
 * about the customer are separate and never shown here.
 */
export function YourNote({ userId }: { userId: string }) {
	const qc = useQueryClient();
	const note = useQuery(myNoteQuery(userId));
	const saved = note.data?.note ?? "";
	const [draft, setDraft] = useState(saved);
	const [savedFlash, setSavedFlash] = useState(false);
	const id = useId();

	// Load the stored note once it arrives (or after another tab saved it).
	useEffect(() => setDraft(saved), [saved]);

	const save = useMutation({
		mutationFn: (text: string | null) => setMyNote(text),
		onSuccess: (next) => {
			qc.setQueryData<CustomerNote>(chatKeys.note(userId), next);
			setSavedFlash(true);
			setTimeout(() => setSavedFlash(false), 2000);
		},
	});

	if (note.isPending) {
		return <div aria-busy="true" className="skeleton h-24 rounded-md" />;
	}
	if (note.isError) {
		return (
			<p role="alert" className="text-sm text-ink-2">
				Couldn’t load your note.{" "}
				<button
					type="button"
					onClick={() => void note.refetch()}
					className="min-h-11 text-accent-2 hover:underline"
				>
					Retry
				</button>
			</p>
		);
	}

	const dirty = draft.trim() !== saved;
	const submit = (e: FormEvent) => {
		e.preventDefault();
		if (dirty && !save.isPending) save.mutate(draft.trim() || null);
	};
	const error = save.error
		? isApiError(save.error) && !save.error.isUnavailable
			? save.error.message
			: "Couldn’t save. Try again."
		: null;

	return (
		<form onSubmit={submit}>
			<label
				htmlFor={id}
				className="mb-2 block text-xs leading-relaxed text-ink-2"
			>
				Anything the team should keep in mind — e.g. your game ID, server or
				best time to reach you. The team can read this.
			</label>
			<textarea
				id={id}
				value={draft}
				rows={3}
				maxLength={MAX_NOTE_LENGTH}
				onChange={(e) => setDraft(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(e);
				}}
				placeholder="Write a note for the team"
				className="block w-full resize-y rounded-md border border-line-strong bg-surface px-3 py-2 text-base leading-relaxed text-ink placeholder:text-ink-2/60 focus:border-accent-2 focus:outline-none md:text-sm"
			/>
			<div className="mt-2 flex items-center justify-between gap-3">
				<p
					aria-live="polite"
					className={`min-w-0 truncate tabular-nums text-[0.6875rem] ${error ? "text-error" : "text-ink-2"}`}
				>
					{error ??
						(savedFlash ? "Saved" : `${draft.length} / ${MAX_NOTE_LENGTH}`)}
				</p>
				<button
					type="submit"
					disabled={!dirty || save.isPending}
					className="min-h-11 shrink-0 rounded-md border border-line-strong px-4 text-sm text-ink transition-colors hover:border-ink-2 disabled:opacity-50"
				>
					{save.isPending ? "Saving…" : "Save note"}
				</button>
			</div>
		</form>
	);
}

import { deleteAccount } from "@lqz/chat-core/api/endpoints";
import { chatKeys } from "@lqz/chat-core/chat/queries";
import { ConfirmDialog } from "@lqz/chat-ui/ConfirmDialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

/**
 * "Delete account" in the chat details panel (docs/api/profile-v1.md). The
 * dialog states exactly what goes; on success every cached chat query is
 * dropped and the page falls back to the sign-in screen, like signing out.
 */
export function DeleteAccount() {
	const qc = useQueryClient();
	const [open, setOpen] = useState(false);
	const m = useMutation({
		mutationFn: deleteAccount,
		onSuccess: () => {
			setOpen(false);
			qc.removeQueries({ queryKey: chatKeys.all });
			qc.setQueryData(chatKeys.me, null);
		},
	});
	return (
		<>
			<button
				type="button"
				onClick={() => {
					m.reset();
					setOpen(true);
				}}
				className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-md text-sm text-ink-2 transition-colors hover:text-error"
			>
				Delete account
			</button>
			<ConfirmDialog
				open={open}
				title="Delete your account?"
				confirmLabel="Delete account"
				busy={m.isPending}
				error={
					m.isError
						? "Your account could not be deleted. Please try again."
						: null
				}
				onConfirm={() => m.mutate()}
				onCancel={() => setOpen(false)}
			>
				This permanently deletes your chat history (including files you and the
				team sent), your profile picture and your note, and signs you out on
				every device. It can't be undone. Signing in again later starts a new,
				empty account.
			</ConfirmDialog>
		</>
	);
}

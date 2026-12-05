import { logout } from "@lqz/chat-core/api/endpoints";
import { chatKeys } from "@lqz/chat-core/chat/queries";
import { useMutation, useQueryClient } from "@tanstack/react-query";

/** Sign out and drop every cached chat query (used by the rail and the details panel). */
export function useSignOut() {
	const qc = useQueryClient();
	const m = useMutation({
		mutationFn: logout,
		onSettled: () => {
			qc.removeQueries({ queryKey: chatKeys.all });
			qc.setQueryData(chatKeys.me, null);
		},
	});
	return { signOut: () => m.mutate(), signingOut: m.isPending };
}

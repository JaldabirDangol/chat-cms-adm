import { useQueryClient } from "@tanstack/react-query";
import { useInbox } from "../inbox/InboxProvider";
import { inboxKeys } from "../inbox/inboxQueries";

/** Refetch every cashout list and the customer's profile after a change. */
export function useCashoutRefresh() {
	const { user } = useInbox();
	const qc = useQueryClient();
	return (customerId: string) => {
		void qc.invalidateQueries({ queryKey: inboxKeys.cashoutsAll(user.id) });
		void qc.invalidateQueries({
			queryKey: inboxKeys.customer(user.id, customerId),
		});
	};
}

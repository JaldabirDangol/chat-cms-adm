import { clearCashout, createCashout } from "@lqz/chat-core/api/endpoints";
import type { CustomerProfile } from "@lqz/chat-core/api/schemas";
import { formatAmount, parseAmountCents } from "@lqz/chat-core/chat/cashout";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { PayoutTagsView } from "./PayoutTagsView";
import { cashoutError, useCashoutRefresh } from "./Cashout";

/** In the customer panel: the player's payout tag and putting them in / clearing them from cashout. */
export function CustomerCashout({ customer }: { customer: CustomerProfile }) {
	const refresh = useCashoutRefresh();
	const [amount, setAmount] = useState("");
	const [note, setNote] = useState("");
	const cents = parseAmountCents(amount);
	const pending = customer.cashout;

	const add = useMutation({
		mutationFn: () =>
			createCashout({
				customerId: customer.id,
				amountCents: cents ?? 0,
				note: note.trim() || undefined,
			}),
		onSuccess: () => {
			refresh(customer.id);
			setAmount("");
			setNote("");
		},
	});
	const clear = useMutation({
		mutationFn: (id: string) => clearCashout(id),
		onSuccess: () => refresh(customer.id),
	});
	const submit = (e: FormEvent) => {
		e.preventDefault();
		if (cents && !add.isPending) add.mutate();
	};
	const error = add.error ?? clear.error;
	const input =
		"min-h-11 w-full rounded-lg border border-line-strong bg-bg px-3 text-sm text-ink placeholder:text-ink-2/60 focus:border-accent-2 focus:outline-none";

	return (
		<section className="mt-7 border-t border-line pt-5">
			<h2 className="label mb-3">Cashout</h2>
			<div className="mb-4 text-sm">
				<p className="text-ink-2">Payout tags</p>
				<PayoutTagsView tags={customer.payoutTags} playerName={customer.name} />
			</div>
			{pending ? (
				<div className="rounded-lg border border-accent/40 bg-accent/5 p-3 text-sm">
					<p>
						<span className="text-ink-2">In cashout: </span>
						<span className="font-semibold text-accent tabular-nums">
							{formatAmount(pending.amountCents)}
						</span>
					</p>
					{pending.note && (
						<p className="mt-1 text-xs text-ink [overflow-wrap:anywhere]">
							{pending.note}
						</p>
					)}
					<button
						type="button"
						onClick={() => clear.mutate(pending.id)}
						disabled={clear.isPending}
						className="mt-3 inline-flex min-h-11 items-center rounded-full border border-accent/60 px-4 font-semibold text-accent hover:bg-accent/10 disabled:opacity-50"
					>
						{clear.isPending ? "Clearing…" : "Clear cashout"}
					</button>
				</div>
			) : (
				<form onSubmit={submit} className="space-y-2">
					<input
						value={amount}
						onChange={(e) => setAmount(e.target.value)}
						inputMode="decimal"
						placeholder="Amount, e.g. 25.00"
						aria-label="Cashout amount"
						autoComplete="off"
						className={input}
					/>
					<input
						value={note}
						onChange={(e) => setNote(e.target.value)}
						maxLength={500}
						placeholder="Note (optional)"
						aria-label="Cashout note"
						autoComplete="off"
						className={input}
					/>
					<button
						type="submit"
						disabled={!cents || add.isPending}
						className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-semibold text-bg hover:bg-accent-hi disabled:opacity-50"
					>
						{add.isPending ? "Adding…" : "Put in cashout"}
					</button>
				</form>
			)}
			{error && (
				<p role="alert" className="mt-2 text-xs text-error">
					{cashoutError(error)}
				</p>
			)}
		</section>
	);
}

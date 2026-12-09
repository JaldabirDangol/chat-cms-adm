import { isApiError } from "@lqz/chat-core/api/client";
import {
	clearCashout,
	createCashout,
	searchCustomers,
} from "@lqz/chat-core/api/endpoints";
import type { Cashout as CashoutT } from "@lqz/chat-core/api/schemas";
import { formatAmount, parseAmountCents } from "@lqz/chat-core/chat/cashout";
import { Avatar } from "@lqz/chat-ui/Avatar";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useEffect, useId, useState } from "react";
import { cashoutsQuery, inboxKeys } from "#/lib/inboxQueries";
import { useInbox } from "./InboxProvider";
import { PayoutTagsView } from "./PayoutTagsView";

export const cashoutError = (e: unknown) =>
	isApiError(e) && !e.isUnavailable
		? e.message
		: "Couldn’t reach the server. Try again.";

const timeFmt = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});

/** Invalidate every cashout list and the customer's panel after a change. */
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

/** Players the team has put in cashout: pending ones, then history (docs/api/cashout-v1.md). */
export function CashoutPage() {
	const { user } = useInbox();
	const [tab, setTab] = useState<"pending" | "cleared">("pending");
	const list = useQuery(cashoutsQuery(user.id, tab));
	const pending = useQuery(cashoutsQuery(user.id, "pending"));
	const count = pending.data?.pendingCount ?? 0;

	const tabClass = (on: boolean) =>
		`min-h-11 rounded-full px-4 text-sm font-semibold ${
			on ? "bg-accent text-bg" : "border border-line text-ink-2 hover:text-ink"
		}`;

	return (
		<div className="pane-scroll min-h-0 flex-1 overflow-y-auto">
			<div className="enter mx-auto w-full max-w-3xl px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
				<header className="border-b border-line pb-6">
					<p className="label">Players</p>
					<h1 className="mt-2 font-display text-[clamp(1.75rem,3vw,2.25rem)] leading-tight font-bold tracking-tight">
						Cashout
					</h1>
					<p className="mt-2 max-w-[60ch] text-sm text-ink-2">
						Players waiting to be paid, with the amount and their payout tag.
						Clear a player once they are paid.
					</p>
				</header>

				<AddCashout />

				<div className="mt-10 flex gap-2" role="tablist" aria-label="Cashouts">
					<button
						type="button"
						role="tab"
						aria-selected={tab === "pending"}
						onClick={() => setTab("pending")}
						className={tabClass(tab === "pending")}
					>
						Pending{count > 0 ? ` (${count})` : ""}
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={tab === "cleared"}
						onClick={() => setTab("cleared")}
						className={tabClass(tab === "cleared")}
					>
						Cleared
					</button>
				</div>

				<section aria-label={tab === "pending" ? "Pending" : "Cleared"} className="mt-4">
					{list.isPending ? (
						<div aria-busy="true" className="skeleton h-40 rounded-xl" />
					) : list.isError ? (
						<div
							role="alert"
							className="rounded-xl border border-line p-6 text-sm text-ink-2"
						>
							Couldn’t load the cashouts.{" "}
							<button
								type="button"
								onClick={() => void list.refetch()}
								className="min-h-11 text-accent-2 hover:underline"
							>
								Retry
							</button>
						</div>
					) : list.data.cashouts.length === 0 ? (
						<p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-ink-2">
							{tab === "pending"
								? "Nobody is in cashout. Add a player above, or from their chat."
								: "No cleared cashouts yet."}
						</p>
					) : (
						<ul className="stagger divide-y divide-line overflow-hidden rounded-xl border border-line">
							{list.data.cashouts.map((c) => (
								<CashoutRow key={c.id} cashout={c} />
							))}
						</ul>
					)}
				</section>
			</div>
		</div>
	);
}

function CashoutRow({ cashout: c }: { cashout: CashoutT }) {
	const refresh = useCashoutRefresh();
	const clear = useMutation({
		mutationFn: () => clearCashout(c.id),
		onSuccess: () => refresh(c.customer.id),
	});

	return (
		<li className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
			<Avatar
				name={c.customer.name}
				src={c.customer.avatarUrl}
				className="size-9"
			/>
			<div className="min-w-0 flex-1">
				<p className="flex flex-wrap items-baseline gap-x-2 text-sm">
					{c.conversationId ? (
						<Link
							to="/c/$conversationId"
							params={{ conversationId: c.conversationId }}
							search={(prev) => ({ view: prev.view ?? "all" })}
							className="font-semibold text-ink [overflow-wrap:anywhere] hover:underline"
						>
							{c.customer.name}
						</Link>
					) : (
						<span className="font-semibold text-ink">{c.customer.name}</span>
					)}
					<span className="font-semibold text-accent tabular-nums">
						{formatAmount(c.amountCents)}
					</span>
				</p>
				<div className="mt-1 text-xs text-ink-2">
					<PayoutTagsView
						tags={c.customer.payoutTags}
						playerName={c.customer.name}
					/>
				</div>
				{c.note && (
					<p className="mt-1 text-xs text-ink [overflow-wrap:anywhere]">{c.note}</p>
				)}
				<p className="mt-1 text-xs text-ink-2">
					{c.status === "cleared" && c.clearedAt
						? `Cleared ${timeFmt.format(new Date(c.clearedAt))}${c.clearedBy ? ` by ${c.clearedBy.name}` : ""} · `
						: ""}
					Added {timeFmt.format(new Date(c.createdAt))}
					{c.createdBy && ` by ${c.createdBy.name}`}
				</p>
				{clear.isError && (
					<p role="alert" className="mt-1 text-xs text-error">
						{cashoutError(clear.error)}
					</p>
				)}
			</div>
			{c.status === "pending" && (
				<button
					type="button"
					onClick={() => clear.mutate()}
					disabled={clear.isPending}
					className="inline-flex min-h-11 items-center rounded-full border border-accent/60 px-4 text-sm font-semibold text-accent hover:bg-accent/10 disabled:opacity-50"
				>
					{clear.isPending ? "Clearing…" : "Clear"}
				</button>
			)}
		</li>
	);
}

/** Search a player, enter an amount, put them in cashout. */
function AddCashout() {
	const { user } = useInbox();
	const refresh = useCashoutRefresh();
	const [query, setQuery] = useState("");
	const [q, setQ] = useState("");
	const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
	const [amount, setAmount] = useState("");
	const [note, setNote] = useState("");
	const headingId = useId();

	useEffect(() => {
		const t = setTimeout(() => setQ(query.trim()), 250);
		return () => clearTimeout(t);
	}, [query]);
	const found = useQuery({
		queryKey: inboxKeys.customerSearch(user.id, q),
		queryFn: ({ signal }) => searchCustomers(q, signal),
		enabled: q !== "" && !picked,
		staleTime: 30_000,
	});

	const cents = parseAmountCents(amount);
	const add = useMutation({
		mutationFn: () =>
			createCashout({
				customerId: picked?.id ?? "",
				amountCents: cents ?? 0,
				note: note.trim() || undefined,
			}),
		onSuccess: (c) => {
			refresh(c.customer.id);
			setPicked(null);
			setQuery("");
			setAmount("");
			setNote("");
		},
	});
	const submit = (e: FormEvent) => {
		e.preventDefault();
		if (picked && cents && !add.isPending) add.mutate();
	};
	const input =
		"min-h-11 w-full rounded-lg border border-line-strong bg-bg px-3 text-ink placeholder:text-ink-2/60 focus:border-accent-2 focus:outline-none";

	return (
		<section aria-labelledby={headingId} className="mt-8">
			<h2 id={headingId} className="font-display text-xl font-bold tracking-tight">
				Put a player in cashout
			</h2>
			<form
				onSubmit={submit}
				className="mt-4 grid gap-3 sm:grid-cols-[1.2fr_0.6fr_auto] sm:items-end"
			>
				<div className="relative flex flex-col gap-1.5 text-sm">
					<label htmlFor={`${headingId}-p`} className="text-ink">
						Player
					</label>
					{picked ? (
						<div className="flex min-h-11 items-center justify-between rounded-lg border border-line-strong px-3">
							<span className="truncate">{picked.name}</span>
							<button
								type="button"
								onClick={() => setPicked(null)}
								className="min-h-11 pl-3 text-xs text-accent-2 hover:underline"
							>
								Change
							</button>
						</div>
					) : (
						<>
							<input
								id={`${headingId}-p`}
								value={query}
								onChange={(e) => setQuery(e.target.value)}
								placeholder="Search by name or email"
								autoComplete="off"
								className={input}
							/>
							{q !== "" && found.data && (
								<ul className="absolute top-full right-0 left-0 z-20 mt-1 max-h-60 overflow-y-auto rounded-lg border border-line-strong bg-surface shadow-xl">
									{found.data.length === 0 ? (
										<li className="px-3 py-2 text-xs text-ink-2">No players found.</li>
									) : (
										found.data.map((c) => (
											<li key={c.id}>
												<button
													type="button"
													onClick={() => setPicked({ id: c.id, name: c.name })}
													className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm hover:bg-bg-2"
												>
													<Avatar name={c.name} src={c.avatarUrl} className="size-6" />
													<span className="truncate">{c.name}</span>
													<span className="truncate text-xs text-ink-2">{c.email}</span>
												</button>
											</li>
										))
									)}
								</ul>
							)}
						</>
					)}
				</div>
				<label className="flex flex-col gap-1.5 text-sm">
					<span className="text-ink">Amount</span>
					<input
						value={amount}
						onChange={(e) => setAmount(e.target.value)}
						inputMode="decimal"
						placeholder="e.g. 25.00"
						autoComplete="off"
						className={input}
					/>
				</label>
				<button
					type="submit"
					disabled={!picked || !cents || add.isPending}
					className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-5 text-sm font-semibold text-bg hover:bg-accent-hi disabled:opacity-50"
				>
					{add.isPending ? "Adding…" : "Add"}
				</button>
				<label className="flex flex-col gap-1.5 text-sm sm:col-span-3">
					<span className="text-ink">Note (optional)</span>
					<input
						value={note}
						onChange={(e) => setNote(e.target.value)}
						maxLength={500}
						autoComplete="off"
						className={input}
					/>
				</label>
			</form>
			{amount.trim() !== "" && !cents && (
				<p className="mt-2 text-xs text-ink-2">
					Enter an amount like 25 or 25.50.
				</p>
			)}
			{add.isError && (
				<p
					role="alert"
					className="mt-4 rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-sm"
				>
					{cashoutError(add.error)}
				</p>
			)}
		</section>
	);
}

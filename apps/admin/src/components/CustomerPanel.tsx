import type { Conversation } from "@lqz/chat-core/api/schemas";
import { Avatar } from "@lqz/chat-ui/Avatar";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { customerQuery } from "#/lib/inboxQueries";
import { CustomerCashout } from "./CustomerCashout";
import { CustomerNotes } from "./CustomerNotes";
import { useCustomerOnline, useInbox } from "./InboxProvider";
import { ScamBadge } from "./ScamAlert";

const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const dateTimeFmt = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});
const fmt = (iso: string | null, withTime = false) =>
	iso ? (withTime ? dateTimeFmt : dateFmt).format(new Date(iso)) : "—";

/** Who the customer is and the facts of this conversation. */
export function CustomerPanel({
	conversation,
}: {
	conversation: Conversation;
}) {
	const { user } = useInbox();
	const customer = useQuery(customerQuery(user.id, conversation.customer.id));
	const c = conversation.customer;
	const a = conversation.assignedAgent;
	const online = useCustomerOnline(c.id);

	return (
		<div className="p-5">
			<div className="flex flex-col items-center text-center">
				<Avatar
					name={c.name}
					src={c.avatarUrl}
					className="size-16 text-base"
					online={online || undefined}
				/>
				<p
					className={`mt-3 font-display text-lg font-semibold tracking-tight [overflow-wrap:anywhere] ${c.scamAlert ? "text-error" : ""}`}
				>
					{c.nickname ?? c.name}
					{c.scamAlert && <ScamBadge />}
				</p>
				{c.nickname && (
					<p className="text-sm text-ink-2 [overflow-wrap:anywhere]">
						{c.name}
					</p>
				)}
				<a
					href={`mailto:${c.email}`}
					className="inline-block py-1.5 text-sm text-accent-2 [overflow-wrap:anywhere] hover:underline"
				>
					{c.email}
				</a>
			</div>

			<Section title="Conversation">
				<Fact label="Customer">
					<span className="inline-flex items-start gap-1.5">
						<span
							className={`mt-[0.5em] size-1.5 shrink-0 rounded-full ${online ? "bg-success" : "bg-ink-2"}`}
						/>
						{online ? "Online — chat open" : "Offline"}
					</span>
				</Fact>
				<Fact label="Assignee">
					{a ? (
						<span className="inline-flex items-center gap-1.5">
							<Avatar
								name={a.name}
								src={a.avatarUrl}
								className="size-5 text-[0.5rem]"
							/>
							{a.id === user.id ? "You" : a.name}
						</span>
					) : (
						<span className="text-ink-2">Unassigned</span>
					)}
				</Fact>
				<Fact label="Last activity">
					{fmt(conversation.lastMessageAt, true)}
				</Fact>
			</Section>

			<Section title="Customer">
				{customer.isPending ? (
					<div aria-busy="true" className="space-y-3">
						<div className="skeleton h-4 rounded-sm" />
						<div className="skeleton h-4 w-4/5 rounded-sm" />
						<div className="skeleton h-4 w-3/5 rounded-sm" />
					</div>
				) : customer.isError ? (
					<div role="alert" className="text-sm text-ink-2">
						Couldn’t load the profile.{" "}
						<button
							type="button"
							onClick={() => void customer.refetch()}
							className="min-h-11 text-accent-2 hover:underline"
						>
							Retry
						</button>
					</div>
				) : (
					<>
						<Fact label="Customer since">{fmt(customer.data.createdAt)}</Fact>
						<Fact label="First contact">
							{fmt(customer.data.firstMessageAt, true)}
						</Fact>
						<Fact label="Messages">
							{customer.data.messageCount.toLocaleString()}
						</Fact>
					</>
				)}
			</Section>

			{customer.data && <CustomerCashout customer={customer.data} />}

			{customer.data && (
				<section className="mt-7 border-t border-line pt-5">
					<h2 className="label mb-3">Notes</h2>
					<CustomerNotes
						customerId={c.id}
						conversationId={conversation.id}
						notes={customer.data.notes}
					/>
				</section>
			)}
		</div>
	);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="mt-7 border-t border-line pt-5">
			<h2 className="label mb-3">{title}</h2>
			<dl className="space-y-3">{children}</dl>
		</section>
	);
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="grid grid-cols-[7.5rem_1fr] gap-3 text-sm">
			<dt className="text-ink-2">{label}</dt>
			<dd className="min-w-0 text-ink">{children}</dd>
		</div>
	);
}

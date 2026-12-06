import { BrandBadge } from "@lqz/chat-ui/BrandBadge";

const KEYS: [string, string][] = [
	["J / K", "Next / previous conversation"],
	["Enter", "Write a reply"],
	["A", "Assign to me"],
	["E", "Close or reopen"],
];

/** Thread pane when nothing is open (tablet/desktop only). */
export function NoConversation() {
	return (
		<div className="velvet flex flex-1 items-center justify-center p-8">
			<div className="frame view-in max-w-sm p-8 text-center">
				<span className="mx-auto grid size-12 place-items-center overflow-hidden rounded-full ring-1 ring-accent/35 ring-offset-2 ring-offset-bg">
					<BrandBadge className="size-full" />
				</span>
				<p className="label mt-6">No conversation open</p>
				<p className="mt-3 font-display text-xl font-bold tracking-tight text-balance">
					Pick a conversation from the list to reply.
				</p>
				<dl className="mt-8 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-left text-sm">
					{KEYS.map(([k, v]) => (
						<div key={k} className="contents">
							<dt>
								<kbd className="rounded-[4px] border border-line-strong bg-surface px-1.5 py-0.5 tabular-nums text-[0.6875rem] text-ink">
									{k}
								</kbd>
							</dt>
							<dd className="text-ink-2">{v}</dd>
						</div>
					))}
				</dl>
			</div>
		</div>
	);
}

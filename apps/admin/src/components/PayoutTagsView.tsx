import type { PayoutTag } from "@lqz/chat-core/api/schemas";

/** The player's payout tags for the team: name and, when given, a tappable image. */
export function PayoutTagsView({
	tags,
	playerName,
}: {
	tags: PayoutTag[];
	playerName: string;
}) {
	if (tags.length === 0) {
		return <span className="text-ink-2">No payout tag yet</span>;
	}
	return (
		<ul className="mt-1 flex flex-wrap gap-2">
			{tags.map((t) => (
				<li
					key={t.id}
					className="flex items-center gap-2 rounded-lg border border-line bg-bg/60 py-1 pr-3 pl-1"
				>
					{t.imageUrl ? (
						<a href={t.imageUrl} target="_blank" rel="noreferrer">
							<img
								src={t.imageUrl}
								alt={`${playerName}’s tag ${t.name}`}
								className="size-10 rounded-md object-cover"
							/>
						</a>
					) : (
						<span
							aria-hidden="true"
							className="grid size-10 place-items-center rounded-md bg-surface text-ink-2"
						>
							$
						</span>
					)}
					<span className="text-sm font-semibold text-ink [overflow-wrap:anywhere]">
						{t.name}
					</span>
				</li>
			))}
		</ul>
	);
}

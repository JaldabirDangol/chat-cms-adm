import { getPublicLiveWins } from "@lqz/chat-core/api/endpoints";
import type { LiveWin } from "@lqz/chat-core/api/schemas";
import { useQuery } from "@tanstack/react-query";
import type { CSSProperties } from "react";
import { tickerSeconds } from "#/lib/liveWins/ticker";
import { CrownPip } from "./ui";

/**
 * Scrolling strip above the site header: recent wins the team posts in the inbox (docs/api/live-wins-v1.md).
 * Client-only; renders nothing while off, empty or unreachable.
 */
export function LiveWinsBanner() {
	const { data } = useQuery({
		queryKey: ["live-wins"],
		queryFn: ({ signal }) => getPublicLiveWins(signal),
		staleTime: 30_000,
		refetchInterval: 60_000,
	});
	if (!data?.enabled || data.wins.length === 0) return null;

	return (
		<section
			aria-label="Recent wins"
			className="live-wins relative flex items-center overflow-hidden border-b border-line bg-bg-2"
		>
			<p className="relative z-10 flex shrink-0 items-center gap-2 self-stretch bg-bg-2 py-2 pr-4 pl-5 text-xs font-semibold tracking-[0.14em] text-accent uppercase shadow-[12px_0_16px_-6px_var(--color-bg-2)] sm:pl-8">
				<span
					aria-hidden="true"
					className="live-dot size-2 rounded-full bg-queen"
				/>
				Live wins
			</p>
			<div className="min-w-0 flex-1 overflow-hidden">
				<div
					className="live-wins-track flex w-max"
					style={
						{
							"--ticker-duration": `${tickerSeconds(data.wins.length)}s`,
						} as CSSProperties
					}
				>
					<WinRow wins={data.wins} />
					<WinRow wins={data.wins} hidden />
				</div>
			</div>
		</section>
	);
}

function WinRow({ wins, hidden }: { wins: LiveWin[]; hidden?: boolean }) {
	return (
		<ul aria-hidden={hidden || undefined} className="flex shrink-0">
			{wins.map((w) => (
				<li
					key={w.id}
					className="flex items-center gap-2 py-2 pr-8 text-sm whitespace-nowrap"
				>
					<CrownPip className="size-3 text-accent/70" />
					<span className="font-semibold text-ink">{w.player}</span>
					<span className="text-ink-2">won</span>
					<span className="font-display font-bold text-accent">{w.amount}</span>
					<span className="text-ink-2">on</span>
					<span className="text-queen">{w.game}</span>
				</li>
			))}
		</ul>
	);
}

import type { ReactNode } from "react";

/**
 * The narrow navigation rail shared by the agent inbox and the customer chat
 * (tablet and desktop): icon + small label per item; the active one is highlighted in gold (no box).
 * Each app renders its own router links with these classes and `RailItemBody`.
 */
export const railNavClass =
	"hidden w-20 shrink-0 flex-col items-center border-r border-line bg-bg-2 py-3 md:flex";

export function railItemClass(active: boolean): string {
	// The icon lifts a touch on hover; the active one sits lifted, in gold, with no box.
	return `relative flex w-16 flex-col items-center gap-1 rounded-xl pt-2 pb-1.5 transition-colors [&>span:first-child]:transition-transform [&>span:first-child]:duration-300 [&>span:first-child]:ease-[var(--ease-out-quart)] hover:[&>span:first-child]:-translate-y-0.5 ${
		active
			? "text-accent [&>span:first-child]:-translate-y-0.5"
			: "text-ink-2 hover:text-ink"
	}`;
}

export function RailItemBody({
	icon,
	label,
	badge,
}: {
	icon: ReactNode;
	label: string;
	/** Count shown on the icon (e.g. unread); hidden when 0 or undefined. */
	badge?: number;
}) {
	return (
		<>
			<span className="relative grid size-6 place-items-center">
				{icon}
				{badge !== undefined && badge > 0 && (
					<span
						key={badge}
						aria-hidden="true"
						className="badge-pop absolute -top-1.5 -right-2.5 grid min-w-4.5 place-items-center rounded-full bg-queen px-1 text-[0.625rem] leading-4.5 font-bold text-white tabular-nums"
					>
						{badge > 99 ? "99+" : badge}
					</span>
				)}
			</span>
			<span className="text-[0.6875rem] leading-4 font-semibold">{label}</span>
		</>
	);
}

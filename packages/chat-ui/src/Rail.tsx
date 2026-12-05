import type { ReactNode } from "react";

/**
 * The narrow navigation rail shared by the agent inbox and the customer chat
 * (tablet and desktop): icon + small label per item, accent bar on the active one.
 * Each app renders its own router links with these classes and `RailItemBody`.
 */
export const railNavClass =
	"hidden w-20 shrink-0 flex-col items-center border-r border-line bg-bg-2 py-3 md:flex";

export function railItemClass(active: boolean): string {
	return `relative flex w-16 flex-col items-center gap-1 rounded-md pt-2 pb-1.5 transition-colors ${
		active
			? "bg-surface text-ink before:absolute before:top-3 before:bottom-3 before:-left-2 before:w-0.5 before:rounded-full before:bg-accent"
			: "text-ink-2 hover:bg-surface hover:text-ink"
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
						aria-hidden="true"
						className="absolute -top-1.5 -right-2.5 grid min-w-4.5 place-items-center rounded-full bg-accent px-1 font-mono text-[0.625rem] leading-4.5 font-medium text-bg"
					>
						{badge > 99 ? "99+" : badge}
					</span>
				)}
			</span>
			<span className="text-[0.6875rem] leading-4 font-medium tracking-tight">
				{label}
			</span>
		</>
	);
}

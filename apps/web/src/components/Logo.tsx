import { BrandBadge } from "@lqz/chat-ui/BrandBadge";

type LogoProps = {
	className?: string;
	/** Hide the wordmark and show only the round badge. */
	markOnly?: boolean;
};

/**
 * Round badge + typeset wordmark in the logo's own colours:
 * "LUCY'S" in cream, "Queen" in magenta, "Zone" in crown gold.
 */
export function Logo({ className = "", markOnly = false }: LogoProps) {
	return (
		<span className={`inline-flex items-center gap-3 ${className}`}>
			<BrandBadge
				priority
				className="size-10 ring-1 ring-accent/40 ring-offset-2 ring-offset-bg"
			/>
			{!markOnly && (
				<span className="flex flex-col leading-none">
					<span className="font-display text-[0.6875rem] font-bold tracking-[0.18em] text-ink">
						LUCY’S
					</span>
					<span className="mt-0.5 font-display text-[1.125rem] font-extrabold tracking-[-0.01em]">
						<span className="text-accent-2">Queen</span>{" "}
						<span className="text-accent">Zone</span>
					</span>
				</span>
			)}
		</span>
	);
}

import { LogoMark } from "@lqz/chat-ui/icons";

export { LogoMark };

type LogoProps = {
	className?: string;
	/** Hide the wordmark and show only the crown mark. */
	markOnly?: boolean;
};

export function Logo({ className = "", markOnly = false }: LogoProps) {
	return (
		<span className={`inline-flex items-center gap-2.5 ${className}`}>
			<span className="grid size-9 place-items-center rounded-[6px] border border-line bg-surface text-accent">
				<LogoMark className="size-6" />
			</span>
			{!markOnly && (
				<span className="flex flex-col leading-none">
					<span className="font-display text-[0.95rem] font-bold tracking-tight text-ink">
						LUCY QUEEN
					</span>
					<span className="mt-1 font-mono text-[0.625rem] tracking-[0.32em] text-accent">
						ZONE
					</span>
				</span>
			)}
		</span>
	);
}

type LogoProps = {
	className?: string;
	/** Hide the wordmark and show only the crown mark. */
	markOnly?: boolean;
};

/** Crown mark: three rising points on a base bar. Lime on dark. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
	return (
		<svg viewBox="0 0 32 32" className={className} aria-hidden="true">
			<path d="M6 23V10l6 5 4-8 4 8 6-5v13z" fill="currentColor" />
			<rect x="6" y="25" width="20" height="2" fill="currentColor" />
		</svg>
	);
}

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

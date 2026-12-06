import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

/** Small crown pip: the brand's list/section marker (from the logo's crown). */
export function CrownPip({ className = "size-3.5" }: { className?: string }) {
	return (
		<svg
			viewBox="0 0 16 16"
			aria-hidden="true"
			className={`shrink-0 ${className}`}
			fill="currentColor"
		>
			<path d="M2 12.5 1 4.5l4 3 3-5.5 3 5.5 4-3-1 8z" />
			<rect x="2" y="13.5" width="12" height="1.5" rx=".75" />
		</svg>
	);
}

/** Section kicker: crown pip + short label. Used sparingly, not on every section. */
export function SectionLabel({ children }: { children: ReactNode }) {
	return (
		<p className="label flex items-center gap-2.5 text-accent">
			<CrownPip />
			<span>{children}</span>
		</p>
	);
}

type ButtonLinkProps = {
	to: "/" | "/about" | "/rules" | "/chat";
	children: ReactNode;
	variant?: "primary" | "ghost";
};

/**
 * Pill "chip" buttons: gold for the main action, outlined for the rest. The
 * gold one gets a light sweep on hover (`.btn-shine`), and once on arrival
 * inside a `data-shine` block.
 */
export function ButtonLink({
	to,
	children,
	variant = "primary",
}: ButtonLinkProps) {
	const base =
		"group inline-flex min-h-12 items-center gap-3 rounded-full px-6 text-[0.9375rem] font-semibold transition-[background-color,color,border-color,box-shadow,transform] duration-200 active:scale-[0.97]";
	const styles =
		variant === "primary"
			? "btn-shine bg-accent text-bg shadow-[0_8px_28px_-10px_rgb(245_194_58/0.7),inset_0_-2px_0_rgb(0_0_0/0.18)] hover:bg-accent-hi"
			: "border border-line-strong text-ink hover:border-accent-2/70 hover:text-ink";
	return (
		<Link to={to} className={`${base} ${styles}`}>
			{children}
			<span
				aria-hidden="true"
				className="transition-transform duration-200 group-hover:translate-x-1"
			>
				→
			</span>
		</Link>
	);
}

/** Honest empty state: says what will appear here and why it is empty. */
export function EmptyState({ title, text }: { title: string; text: string }) {
	return (
		<div className="frame velvet flex min-h-48 flex-col items-start justify-end gap-2 p-6 sm:p-8">
			<p className="label flex items-center gap-2">
				<span className="inline-block size-1.5 rounded-full bg-ink-3" />
				Nothing published yet
			</p>
			<p className="font-display text-xl font-bold text-ink">{title}</p>
			<p className="max-w-md text-sm leading-relaxed text-ink-2">{text}</p>
		</div>
	);
}

/** Inner-page header: big display heading on a soft violet stage. */
export function PageHeader({
	label,
	heading,
	lead,
}: {
	label: string;
	heading: string;
	lead: string;
}) {
	return (
		<section className="velvet overflow-hidden border-b border-line">
			<div className="mx-auto max-w-7xl px-5 pt-16 pb-14 sm:px-8 sm:pt-24 sm:pb-20">
				<div data-reveal="label">
					<SectionLabel>{label}</SectionLabel>
				</div>
				<h1
					data-reveal="heading"
					className="mt-6 max-w-4xl font-display text-[clamp(2.5rem,7vw,5rem)] leading-[0.96] font-extrabold tracking-[-0.022em]"
				>
					{heading}
				</h1>
				<p
					data-reveal="up"
					className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-2 text-pretty"
				>
					{lead}
				</p>
			</div>
		</section>
	);
}

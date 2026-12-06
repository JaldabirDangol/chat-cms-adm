import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

/** Mono section label: "[ 02 ]  What we do" */
export function SectionLabel({
	index,
	children,
}: {
	index: string;
	children: ReactNode;
}) {
	return (
		<p className="label flex items-center gap-3">
			<span className="text-accent">[ {index} ]</span>
			<span>{children}</span>
		</p>
	);
}

type ButtonLinkProps = {
	to: "/" | "/about" | "/rules" | "/chat";
	children: ReactNode;
	variant?: "primary" | "ghost";
};

export function ButtonLink({
	to,
	children,
	variant = "primary",
}: ButtonLinkProps) {
	const base =
		"group inline-flex min-h-11 items-center gap-3 rounded-md px-5 text-sm font-medium transition-[background-color,color,border-color,transform] duration-200 active:scale-[0.98]";
	const styles =
		variant === "primary"
			? "bg-accent text-bg hover:bg-[#e4ff7a]"
			: "border border-line-strong text-ink hover:border-ink-2";
	return (
		<Link to={to} className={`${base} ${styles}`}>
			{children}
			<span
				aria-hidden="true"
				className="font-mono transition-transform duration-200 group-hover:translate-x-0.5"
			>
				→
			</span>
		</Link>
	);
}

/** Honest empty state: says what will appear here and why it is empty. */
export function EmptyState({ title, text }: { title: string; text: string }) {
	return (
		<div className="ticks dot-grid flex min-h-48 flex-col items-start justify-end gap-2 p-6 sm:p-8">
			<p className="label">
				<span className="mr-2 inline-block size-1.5 rounded-full bg-ink-2 align-middle" />
				Nothing published yet
			</p>
			<p className="font-display text-xl font-medium text-ink">{title}</p>
			<p className="max-w-md text-sm leading-relaxed text-ink-2">{text}</p>
		</div>
	);
}

export function PageHeader({
	index,
	label,
	heading,
	lead,
}: {
	index: string;
	label: string;
	heading: string;
	lead: string;
}) {
	return (
		<section className="border-b border-line">
			<div className="enter mx-auto max-w-7xl px-5 pt-16 pb-14 sm:px-8 sm:pt-24 sm:pb-20">
				<SectionLabel index={index}>{label}</SectionLabel>
				<h1 className="mt-6 max-w-4xl font-display text-[clamp(2.5rem,7vw,5rem)] leading-[0.95] font-semibold tracking-[-0.03em] text-balance">
					{heading}
				</h1>
				<p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-2 text-pretty">
					{lead}
				</p>
			</div>
		</section>
	);
}

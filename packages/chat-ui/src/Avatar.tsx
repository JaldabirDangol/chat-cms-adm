import { useState } from "react";
import { LogoMark } from "./icons";

export function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	const first = parts[0]?.[0] ?? "?";
	const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
	return (first + last).toUpperCase();
}

/** Person avatar: photo when available (Google), otherwise initials. */
export function Avatar({
	name,
	src,
	className = "size-8",
	online,
}: {
	name: string;
	src: string | null;
	className?: string;
	/** Show a presence dot (true = online, false = away); omit for none. */
	online?: boolean;
}) {
	const [broken, setBroken] = useState(false);
	const face =
		src && !broken ? (
			<img
				src={src}
				alt=""
				referrerPolicy="no-referrer"
				onError={() => setBroken(true)}
				className={`${className} shrink-0 rounded-full border border-line bg-surface object-cover`}
			/>
		) : (
			<span
				aria-hidden="true"
				className={`${className} grid shrink-0 place-items-center rounded-full border border-line-strong bg-surface font-mono text-[0.6875rem] text-ink-2`}
			>
				{initials(name)}
			</span>
		);
	if (online === undefined) return face;
	return (
		<span className="relative inline-flex shrink-0">
			{face}
			<span
				aria-hidden="true"
				className={`absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-bg ${online ? "bg-success" : "bg-ink-2"}`}
			/>
		</span>
	);
}

/** The support team's mark: the crown in a lime-edged square. */
export function SupportAvatar({
	className = "size-8",
}: {
	className?: string;
}) {
	return (
		<span
			aria-hidden="true"
			className={`${className} grid shrink-0 place-items-center rounded-[6px] border border-line bg-surface text-accent`}
		>
			<LogoMark className="size-[62%]" />
		</span>
	);
}

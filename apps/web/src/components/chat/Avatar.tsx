import { useState } from "react";
import { LogoMark } from "#/components/Logo";

function initials(name: string): string {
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
}: {
	name: string;
	src: string | null;
	className?: string;
}) {
	const [broken, setBroken] = useState(false);
	if (src && !broken) {
		return (
			<img
				src={src}
				alt=""
				referrerPolicy="no-referrer"
				onError={() => setBroken(true)}
				className={`${className} shrink-0 rounded-full border border-line bg-surface object-cover`}
			/>
		);
	}
	return (
		<span
			aria-hidden="true"
			className={`${className} grid shrink-0 place-items-center rounded-full border border-line-strong bg-surface font-mono text-[0.6875rem] text-ink-2`}
		>
			{initials(name)}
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

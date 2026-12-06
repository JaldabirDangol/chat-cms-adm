import type { ReactNode } from "react";

/** "Ann is typing", "Ann and Sam are typing", "3 people are typing". */
export function typingLabel(names: readonly string[]): string {
	if (names.length === 0) return "";
	if (names.length === 1) return `${names[0]} is typing`;
	if (names.length === 2) return `${names[0]} and ${names[1]} are typing`;
	return `${names.length} people are typing`;
}

/** Three-dot typing bubble. The dots stop moving under reduced motion. */
export function TypingIndicator({
	names,
	avatar,
	align = "left",
}: {
	names: readonly string[];
	avatar?: ReactNode;
	align?: "left" | "right";
}) {
	if (names.length === 0) return null;
	const label = typingLabel(names);
	return (
		<div
			className={`msg-in flex items-end gap-2 ${align === "right" ? "flex-row-reverse" : ""}`}
		>
			{avatar}
			<div
				className={`flex flex-col ${align === "right" ? "items-end" : "items-start"}`}
			>
				<span
					aria-hidden="true"
					className="inline-flex h-9 items-center gap-1 rounded-[14px] border border-line bg-surface px-3.5"
				>
					<span className="typing-dot size-1.5 rounded-full bg-ink-2" />
					<span className="typing-dot size-1.5 rounded-full bg-ink-2" />
					<span className="typing-dot size-1.5 rounded-full bg-ink-2" />
				</span>
				<span className="mt-1 px-1 tabular-nums text-[0.6875rem] text-ink-2">
					{label}…
				</span>
			</div>
		</div>
	);
}

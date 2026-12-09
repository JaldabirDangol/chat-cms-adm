import { payoutTagsQuery } from "@lqz/chat-core/chat/queries";
import { WalletIcon } from "@lqz/chat-ui/icons";
import { PayoutTagForm } from "@lqz/chat-ui/PayoutTagForm";
import { useOutsideClose } from "@lqz/chat-ui/popover";
import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";

/**
 * The player's payout tag, from the chat header (docs/api/cashout-v1.md).
 * A dot shows when a tag is saved.
 */
export function PayoutTagButton({ userId }: { userId: string }) {
	const [open, setOpen] = useState(false);
	const id = useId();
	const button = useRef<HTMLButtonElement>(null);
	const tags = useQuery(payoutTagsQuery(userId));
	const count = tags.data?.length ?? 0;
	const hasTag = count > 0;
	const close = (refocus: boolean) => {
		setOpen(false);
		if (refocus) button.current?.focus();
	};
	const ref = useOutsideClose(open, () => close(false));

	return (
		<div ref={ref} className="relative shrink-0">
			<button
				ref={button}
				type="button"
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-controls={id}
				onClick={() => setOpen((v) => !v)}
				title={hasTag ? "Your payout tags" : "Add your payout tag"}
				className="relative inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md text-sm text-ink-2 transition-colors hover:bg-surface hover:text-ink sm:border sm:border-line-strong sm:px-2.5 sm:text-ink sm:hover:border-ink-2 sm:hover:bg-transparent"
			>
				<WalletIcon className="size-5 sm:size-4 sm:text-ink-2" />
				<span className="sr-only sm:not-sr-only">Tag</span>
				{hasTag && (
					<span className="absolute top-1.5 right-1.5 size-2.5 rounded-full border-2 border-bg bg-accent sm:-top-1 sm:-right-1">
						<span className="sr-only"> (saved)</span>
					</span>
				)}
			</button>
			{open && (
				<div
					id={id}
					role="dialog"
					aria-label="Payout tags"
					onKeyDown={(e) => {
						if (e.key === "Escape") {
							e.preventDefault();
							close(true);
						}
					}}
					className="pop-in absolute top-full right-0 z-40 mt-2 max-h-[min(34rem,calc(100dvh-6rem))] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-md border border-line-strong bg-surface p-4 shadow-2xl shadow-black/50"
				>
					<p className="label mb-3">Payout tags</p>
					<PayoutTagForm userId={userId} />
				</div>
			)}
		</div>
	);
}

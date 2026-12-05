import { XIcon } from "@lqz/chat-ui/icons";
import { type ReactNode, useEffect, useRef } from "react";

/**
 * Right-side slide-over (customer details below 1280 px). Modal: focus moves
 * in on open and back to the opener on close; Escape and the backdrop close.
 */
export function Drawer({
	open,
	title,
	onClose,
	children,
}: {
	open: boolean;
	title: string;
	onClose: () => void;
	children: ReactNode;
}) {
	const panel = useRef<HTMLDivElement>(null);
	const closeRef = useRef(onClose);
	closeRef.current = onClose;

	useEffect(() => {
		if (!open) return;
		const opener = document.activeElement as HTMLElement | null;
		panel.current?.focus();
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.stopPropagation();
				closeRef.current();
			}
			if (e.key === "Tab" && panel.current) {
				const f = panel.current.querySelectorAll<HTMLElement>(
					'button, a[href], input, [tabindex]:not([tabindex="-1"])',
				);
				const first = f[0];
				const last = f[f.length - 1];
				if (!first || !last) return;
				if (e.shiftKey && document.activeElement === first) {
					e.preventDefault();
					last.focus();
				} else if (!e.shiftKey && document.activeElement === last) {
					e.preventDefault();
					first.focus();
				}
			}
		};
		document.addEventListener("keydown", onKey, true);
		return () => {
			document.removeEventListener("keydown", onKey, true);
			opener?.focus();
		};
	}, [open]);

	if (!open) return null;
	return (
		<div className="fixed inset-0 z-50 xl:hidden">
			<button
				type="button"
				aria-label="Close details"
				tabIndex={-1}
				onClick={onClose}
				className="fade-in absolute inset-0 bg-black/60"
			/>
			<div
				ref={panel}
				role="dialog"
				aria-modal="true"
				aria-label={title}
				tabIndex={-1}
				className="drawer-in absolute inset-y-0 right-0 flex w-[min(360px,100%)] flex-col border-l border-line bg-bg-2 shadow-2xl shadow-black/60 focus:outline-none"
			>
				<div className="flex h-16 shrink-0 items-center justify-between border-b border-line pr-2 pl-5">
					<p className="label">{title}</p>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close details"
						className="grid size-11 place-items-center rounded-md text-ink-2 hover:bg-surface hover:text-ink"
					>
						<XIcon />
					</button>
				</div>
				<div className="pane-scroll min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
					{children}
				</div>
			</div>
		</div>
	);
}

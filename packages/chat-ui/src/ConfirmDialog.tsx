import { type ReactNode, useEffect, useRef } from "react";

/**
 * Modal confirmation for destructive actions (native <dialog>: focus trap,
 * Escape and backdrop close). States the consequence; the confirm button is
 * the only red control.
 */
export function ConfirmDialog({
	open,
	title,
	children,
	confirmLabel,
	busy = false,
	error,
	onConfirm,
	onCancel,
}: {
	open: boolean;
	title: string;
	children: ReactNode;
	confirmLabel: string;
	busy?: boolean;
	error?: string | null;
	onConfirm: () => void;
	onCancel: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const d = ref.current;
		if (!d) return;
		if (open && !d.open) d.showModal();
		if (!open && d.open) d.close();
	}, [open]);

	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click is a mouse shortcut; Escape (onCancel) is the keyboard path
		<dialog
			ref={ref}
			onCancel={(e) => {
				e.preventDefault();
				if (!busy) onCancel();
			}}
			onClick={(e) => {
				if (e.target === e.currentTarget && !busy) onCancel();
			}}
			className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-md border border-line-strong bg-surface p-0 text-ink shadow-2xl shadow-black/60 backdrop:bg-black/60"
		>
			<div className="p-6">
				<h2 className="font-display text-lg font-semibold tracking-tight">
					{title}
				</h2>
				<div className="mt-2 text-sm leading-relaxed text-ink-2">
					{children}
				</div>
				{error && (
					<p
						role="alert"
						className="mt-4 rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-sm"
					>
						{error}
					</p>
				)}
				<div className="mt-6 flex flex-wrap justify-end gap-3">
					<button
						type="button"
						onClick={onCancel}
						disabled={busy}
						className="inline-flex min-h-11 items-center rounded-md border border-line-strong px-4 text-sm text-ink hover:border-ink-2 disabled:opacity-60"
					>
						Cancel
					</button>
					<button
						type="button"
						onClick={onConfirm}
						disabled={busy}
						className="inline-flex min-h-11 items-center rounded-md bg-error px-4 text-sm font-medium text-bg hover:bg-[#ff95a3] disabled:opacity-60"
					>
						{busy ? "Working…" : confirmLabel}
					</button>
				</div>
			</div>
		</dialog>
	);
}

import {
	ATTACHMENT_ACCEPT,
	type Attachment,
	MAX_MESSAGE_LENGTH,
} from "@lqz/chat-core/api/schemas";
import {
	type ClipboardEvent,
	type DragEvent,
	type FormEvent,
	type KeyboardEvent,
	type Ref,
	useEffect,
	useId,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { AttachmentTray, useAttachmentDraft } from "./AttachmentTray";
import { EmojiPicker } from "./EmojiPicker";
import { insertAtCursor } from "./emoji";
import { PaperclipIcon, SendIcon, SmileIcon } from "./icons";
import { useOutsideClose } from "./popover";

/** Show the counter once the draft is this close to the limit. */
const COUNTER_FROM = MAX_MESSAGE_LENGTH - 400;
const MAX_ROWS = 6;
const LINE_PX = 24;
const PAD_PX = 18;

export type ComposerHandle = { focus: () => void };

/**
 * Message composer. Enter sends, Shift+Enter adds a line. Sending never
 * blocks: the message is queued in the outbox and appears instantly, and
 * focus stays in the textarea. The emoji button opens a small picker that
 * inserts at the caret. Files (button, paste or drop) upload right away and
 * are sent with the next message; a message may be files only.
 */
export function Composer({
	onSend,
	label,
	placeholder = "Write a message…",
	onDraftChange,
	onStopTyping,
	handle,
	autoFocus = false,
	className = "",
}: {
	/** Returns a validation message, or null when the message was queued. */
	onSend: (text: string, attachments: Attachment[]) => string | null;
	/** Accessible name of the textarea. */
	label: string;
	placeholder?: string;
	/** Every edit, with whether the draft has text (drives typing frames). */
	onDraftChange?: (hasText: boolean) => void;
	/** Blur, send or clear: the user stopped typing. */
	onStopTyping?: () => void;
	handle?: Ref<ComposerHandle>;
	/** Focus on mount on devices with a precise pointer (not phones: no surprise keyboard). */
	autoFocus?: boolean;
	className?: string;
}) {
	const [text, setText] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [picker, setPicker] = useState<"closed" | "mouse" | "keyboard">(
		"closed",
	);
	const ref = useRef<HTMLTextAreaElement>(null);
	const selection = useRef<{ start: number; end: number } | null>(null);
	const pendingCaret = useRef<number | null>(null);
	const id = useId();
	const pickerId = `${id}-emoji`;
	const length = text.length;
	const over = length > MAX_MESSAGE_LENGTH;
	const draft = useAttachmentDraft();
	const fileInput = useRef<HTMLInputElement>(null);
	const [dragging, setDragging] = useState(false);
	const empty = text.trim().length === 0 && draft.ready.length === 0;
	const blocked = draft.uploading || draft.failed;

	useImperativeHandle(handle, () => ({ focus: () => ref.current?.focus() }));

	useEffect(() => {
		if (autoFocus && window.matchMedia("(pointer: fine)").matches) {
			ref.current?.focus();
		}
	}, [autoFocus]);

	const closePicker = (refocus: boolean) => {
		setPicker("closed");
		if (refocus) ref.current?.focus();
	};
	const pickerRef = useOutsideClose(picker !== "closed", () =>
		closePicker(false),
	);

	// Autosize up to MAX_ROWS lines, then scroll inside. Restore the caret
	// after an emoji insert.
	// biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when the text changes
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		el.style.height = "auto";
		const max = MAX_ROWS * LINE_PX + PAD_PX;
		el.style.height = `${Math.min(el.scrollHeight, max)}px`;
		el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
		if (pendingCaret.current !== null) {
			const c = pendingCaret.current;
			pendingCaret.current = null;
			el.setSelectionRange(c, c);
		}
	}, [text]);

	const rememberSelection = () => {
		const el = ref.current;
		if (el)
			selection.current = { start: el.selectionStart, end: el.selectionEnd };
	};

	const update = (value: string) => {
		setText(value);
		if (error) setError(null);
		const hasText = value.trim().length > 0;
		if (hasText) onDraftChange?.(true);
		else onStopTyping?.();
	};

	const submit = () => {
		if (empty || over || blocked) return;
		const problem = onSend(text, draft.ready);
		if (problem) {
			setError(problem);
			return;
		}
		setText("");
		draft.clear();
		setError(null);
		selection.current = null;
		onStopTyping?.();
		ref.current?.focus();
	};

	const insertEmoji = (emoji: string) => {
		const sel = selection.current ?? { start: text.length, end: text.length };
		const next = insertAtCursor(text, sel.start, sel.end, emoji);
		selection.current = { start: next.cursor, end: next.cursor };
		pendingCaret.current = next.cursor;
		update(next.value);
	};

	const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
		const files = [...e.clipboardData.files];
		if (files.length === 0) return;
		e.preventDefault();
		draft.add(files);
	};

	const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");
	const onDragOver = (e: DragEvent<HTMLFormElement>) => {
		if (!hasFiles(e)) return;
		e.preventDefault();
		setDragging(true);
	};
	const onDragLeave = (e: DragEvent<HTMLFormElement>) => {
		if (!e.currentTarget.contains(e.relatedTarget as Node | null))
			setDragging(false);
	};
	const onDrop = (e: DragEvent<HTMLFormElement>) => {
		if (!hasFiles(e)) return;
		e.preventDefault();
		setDragging(false);
		draft.add(e.dataTransfer.files);
		ref.current?.focus();
	};

	const status =
		error ??
		draft.notice ??
		(draft.uploading
			? "Uploading…"
			: draft.failed
				? "Remove or retry the files that failed to send."
				: null);

	const onSubmit = (e: FormEvent) => {
		e.preventDefault();
		submit();
	};

	const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
			e.preventDefault();
			submit();
		}
	};

	return (
		<form
			onSubmit={onSubmit}
			onDragOver={onDragOver}
			onDragLeave={onDragLeave}
			onDrop={onDrop}
			className={`relative shrink-0 border-t border-line px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4 sm:pt-3 sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] ${className}`}
		>
			{dragging && (
				<div
					aria-hidden="true"
					className="pointer-events-none absolute inset-1 z-20 grid place-items-center rounded-lg border-2 border-dashed border-accent/70 bg-bg/85 tabular-nums text-[0.8125rem] text-accent"
				>
					Drop files to attach
				</div>
			)}
			<AttachmentTray
				files={draft.files}
				onRemove={draft.remove}
				onRetry={draft.retry}
			/>
			<div className="flex items-end gap-1 sm:gap-2">
				<input
					ref={fileInput}
					type="file"
					multiple
					accept={ATTACHMENT_ACCEPT}
					tabIndex={-1}
					className="sr-only"
					aria-hidden="true"
					onChange={(e) => {
						if (e.target.files) draft.add(e.target.files);
						e.target.value = "";
						ref.current?.focus();
					}}
				/>
				<button
					type="button"
					aria-label="Attach photos or files"
					title="Attach photos or files"
					onMouseDown={(e) => e.preventDefault()}
					onClick={() => fileInput.current?.click()}
					className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:bg-surface hover:text-accent"
				>
					<PaperclipIcon />
				</button>
				<div className="flex min-w-0 flex-1 items-end rounded-[22px] border border-line-strong bg-surface transition-colors focus-within:border-accent-2">
					<label htmlFor={id} className="sr-only">
						{label}
					</label>
					<textarea
						id={id}
						ref={ref}
						rows={1}
						value={text}
						onChange={(e) => update(e.target.value)}
						onSelect={rememberSelection}
						onBlur={() => {
							rememberSelection();
							onStopTyping?.();
						}}
						onKeyDown={onKeyDown}
						onPaste={onPaste}
						placeholder={placeholder}
						aria-describedby={`${id}-meta`}
						aria-invalid={over || undefined}
						enterKeyHint="send"
						className="block min-h-[42px] min-w-0 flex-1 resize-none bg-transparent py-[9px] pl-4 text-base leading-6 text-ink placeholder:truncate placeholder:text-ink-3 focus:outline-none md:text-[0.9375rem]"
					/>
					{/* Not positioned: the picker anchors to the form so it never overflows the pane. */}
					<div ref={pickerRef} className="shrink-0 self-end">
						<button
							type="button"
							aria-label={picker === "closed" ? "Add emoji" : "Close emoji"}
							aria-expanded={picker !== "closed"}
							aria-controls={pickerId}
							aria-haspopup="dialog"
							// Keep the caret where it is in the textarea.
							onMouseDown={(e) => {
								rememberSelection();
								e.preventDefault();
							}}
							onClick={(e) => {
								rememberSelection();
								setPicker((p) =>
									p === "closed"
										? e.detail === 0
											? "keyboard"
											: "mouse"
										: "closed",
								);
							}}
							onKeyDown={(e) => {
								if (e.key === "Escape" && picker !== "closed") {
									e.stopPropagation();
									closePicker(true);
								}
							}}
							className={`grid h-[42px] w-11 place-items-center rounded-full transition-colors hover:text-ink ${picker !== "closed" ? "text-accent" : "text-ink-2"}`}
						>
							<SmileIcon />
						</button>
						{picker !== "closed" && (
							// biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the popover
							<div
								className="absolute right-3 bottom-full z-30 mb-1 sm:right-4"
								onKeyDown={(e) => {
									if (e.key === "Escape") {
										e.stopPropagation();
										closePicker(true);
									}
								}}
							>
								<EmojiPicker
									id={pickerId}
									onPick={insertEmoji}
									autoFocus={picker === "keyboard"}
								/>
							</div>
						)}
					</div>
				</div>
				<button
					type="submit"
					disabled={empty || over || blocked}
					// Keep focus (and the mobile keyboard) in the textarea.
					onMouseDown={(e) => e.preventDefault()}
					aria-label="Send message"
					className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-bg transition-[background-color,transform,opacity] duration-150 hover:bg-accent-hi active:scale-90 disabled:cursor-not-allowed disabled:bg-surface disabled:text-ink-2 disabled:active:scale-100"
				>
					<SendIcon />
				</button>
			</div>
			<div
				id={`${id}-meta`}
				className={`mt-1.5 min-h-4 items-center ${status || length >= COUNTER_FROM ? "flex" : "hidden md:flex"} justify-between gap-3 px-1 tabular-nums text-[0.6875rem] text-ink-2`}
			>
				<span
					aria-live="polite"
					className={error || draft.notice || draft.failed ? "text-error" : ""}
				>
					{status ?? (
						<span className="hidden md:inline">
							Enter to send · Shift + Enter for a new line
						</span>
					)}
				</span>
				{length >= COUNTER_FROM && (
					<span className={over ? "text-error" : ""}>
						{length.toLocaleString()} / {MAX_MESSAGE_LENGTH.toLocaleString()}
					</span>
				)}
			</div>
		</form>
	);
}

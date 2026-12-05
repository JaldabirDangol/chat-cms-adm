import {
	type FormEvent,
	type KeyboardEvent,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { MAX_MESSAGE_LENGTH } from "#/lib/api/schemas";
import { SendIcon } from "./icons";

/** Show the counter once the draft is this close to the limit. */
const COUNTER_FROM = MAX_MESSAGE_LENGTH - 400;
const MAX_ROWS = 6;
const LINE_PX = 24;
const PAD_PX = 20;

/**
 * Message composer. Enter sends, Shift+Enter adds a line. Sending never
 * blocks: the message is queued in the outbox and appears instantly, and
 * focus stays in the textarea.
 */
export function Composer({
	onSend,
}: {
	/** Returns a validation message, or null when the message was queued. */
	onSend: (text: string) => string | null;
}) {
	const [text, setText] = useState("");
	const [error, setError] = useState<string | null>(null);
	const ref = useRef<HTMLTextAreaElement>(null);
	const id = useId();
	const length = text.length;
	const over = length > MAX_MESSAGE_LENGTH;
	const empty = text.trim().length === 0;

	// Autosize up to MAX_ROWS lines, then scroll inside.
	// biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when the text changes
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		el.style.height = "auto";
		const max = MAX_ROWS * LINE_PX + PAD_PX;
		el.style.height = `${Math.min(el.scrollHeight, max)}px`;
		el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
	}, [text]);

	const submit = () => {
		if (empty || over) return;
		const problem = onSend(text);
		if (problem) {
			setError(problem);
			return;
		}
		setText("");
		setError(null);
		ref.current?.focus();
	};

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
			className="shrink-0 border-t border-line bg-bg px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4 md:bg-bg-2"
		>
			<div className="flex items-end gap-2">
				<label htmlFor={id} className="sr-only">
					Message Lucy Queen Zone Support
				</label>
				<textarea
					id={id}
					ref={ref}
					rows={1}
					value={text}
					onChange={(e) => {
						setText(e.target.value);
						if (error) setError(null);
					}}
					onKeyDown={onKeyDown}
					placeholder="Write a message…"
					aria-describedby={`${id}-meta`}
					aria-invalid={over || undefined}
					enterKeyHint="send"
					className="block min-h-11 flex-1 resize-none rounded-lg border border-line-strong bg-surface px-3.5 py-2.5 text-base leading-6 text-ink placeholder:text-ink-2/70 transition-colors focus:border-accent-2 focus:outline-none md:text-[0.9375rem]"
				/>
				<button
					type="submit"
					disabled={empty || over}
					// Keep focus (and the mobile keyboard) in the textarea.
					onMouseDown={(e) => e.preventDefault()}
					aria-label="Send message"
					className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-bg transition-[background-color,transform,opacity] duration-150 hover:bg-[#e4ff7a] active:scale-90 disabled:cursor-not-allowed disabled:bg-surface disabled:text-ink-2 disabled:active:scale-100"
				>
					<SendIcon />
				</button>
			</div>
			<div
				id={`${id}-meta`}
				className="mt-1.5 flex min-h-4 items-center justify-between gap-3 px-1 font-mono text-[0.6875rem] text-ink-2"
			>
				<span aria-live="polite" className={error ? "text-error" : ""}>
					{error ?? (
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

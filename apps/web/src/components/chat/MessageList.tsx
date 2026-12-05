import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { site } from "#/content/site";
import type { ThreadMessage } from "#/lib/chat/outbox";
import {
	buildTimeline,
	dayLabel,
	type TimelineItem,
	timeLabel,
} from "#/lib/chat/timeline";
import { SupportAvatar } from "./Avatar";
import { ArrowDownIcon } from "./icons";

const NEAR_BOTTOM_PX = 120;

type Props = {
	messages: ThreadMessage[];
	myId: string;
	hasMore: boolean;
	loadingOlder: boolean;
	olderError: boolean;
	onLoadOlder: () => void;
	onRetry: (clientId: string) => void;
	onDiscard: (clientId: string) => void;
};

export function MessageList({
	messages,
	myId,
	hasMore,
	loadingOlder,
	olderError,
	onLoadOlder,
	onRetry,
	onDiscard,
}: Props) {
	const scroller = useRef<HTMLDivElement>(null);
	const topSentinel = useRef<HTMLDivElement>(null);
	const nearBottom = useRef(true);
	const prev = useRef<{ first?: string; last?: string; height: number }>({
		height: 0,
	});
	const [showJump, setShowJump] = useState(false);
	// Only messages that arrive after the thread opened get an entrance animation.
	const [openedAt] = useState(() => Date.now());

	const timeline = useMemo(
		() => buildTimeline(messages, myId),
		[messages, myId],
	);

	const scrollToBottom = useCallback((smooth: boolean) => {
		const el = scroller.current;
		if (!el) return;
		const reduce = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		el.scrollTo({
			top: el.scrollHeight,
			behavior: smooth && !reduce ? "smooth" : "auto",
		});
	}, []);

	// Keep the view anchored: stick to the bottom for new messages when the
	// reader is already there; keep position when older history is prepended.
	useLayoutEffect(() => {
		const el = scroller.current;
		if (!el) return;
		const first = messages[0]?.id;
		const lastMsg = messages[messages.length - 1];
		const last = lastMsg?.id;
		const p = prev.current;

		if (p.last === undefined && last !== undefined) {
			el.scrollTop = el.scrollHeight; // first render with messages
		} else if (first !== p.first && last === p.last) {
			el.scrollTop += el.scrollHeight - p.height; // older page prepended
		} else if (last !== p.last && lastMsg) {
			const mine = lastMsg.sender.id === myId;
			if (mine || nearBottom.current) scrollToBottom(true);
			else setShowJump(true);
		}
		prev.current = { first, last, height: el.scrollHeight };
	}, [messages, myId, scrollToBottom]);

	// Load older history when the top comes into view.
	useEffect(() => {
		const el = topSentinel.current;
		const root = scroller.current;
		if (!el || !root || !hasMore) return;
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) onLoadOlder();
			},
			{ root, rootMargin: "200px 0px 0px 0px" },
		);
		io.observe(el);
		return () => io.disconnect();
	}, [hasMore, onLoadOlder]);

	const onScroll = () => {
		const el = scroller.current;
		if (!el) return;
		nearBottom.current =
			el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
		if (nearBottom.current) setShowJump(false);
	};

	return (
		<div className="relative flex min-h-0 flex-1 flex-col">
			<div
				ref={scroller}
				onScroll={onScroll}
				className="chat-log min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
			>
				<div className="flex min-h-full flex-col justify-end px-3 py-5 sm:px-5">
					<div ref={topSentinel} />
					{hasMore ? (
						<div className="mb-4 flex justify-center">
							<button
								type="button"
								onClick={onLoadOlder}
								disabled={loadingOlder}
								className="label min-h-11 rounded-md px-3 transition-colors hover:text-ink disabled:opacity-60"
							>
								{loadingOlder
									? "Loading earlier messages…"
									: olderError
										? "Couldn’t load — try again"
										: "Load earlier messages"}
							</button>
						</div>
					) : messages.length > 0 ? (
						<p className="label mb-4 text-center text-ink-2/70">
							Start of your conversation
						</p>
					) : null}

					{messages.length === 0 ? (
						<EmptyThread />
					) : (
						<ol
							role="log"
							aria-live="polite"
							aria-relevant="additions"
							aria-label="Messages"
							className="flex flex-col gap-4"
						>
							{timeline.map((item) => (
								<TimelineRow
									key={item.key}
									item={item}
									openedAt={openedAt}
									onRetry={onRetry}
									onDiscard={onDiscard}
								/>
							))}
						</ol>
					)}
				</div>
			</div>

			{showJump && (
				<button
					type="button"
					onClick={() => {
						setShowJump(false);
						scrollToBottom(true);
					}}
					className="enter absolute bottom-3 left-1/2 inline-flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-sm text-ink shadow-xl shadow-black/40"
				>
					<ArrowDownIcon />
					New messages
				</button>
			)}
		</div>
	);
}

function EmptyThread() {
	return (
		<div
			role="log"
			aria-live="polite"
			aria-label="Messages"
			className="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center"
		>
			<div className="ticks dot-grid grid size-28 place-items-center">
				<SupportAvatar className="size-12" />
			</div>
			<p className="label mt-6">New conversation</p>
			<p className="mt-3 max-w-xs font-display text-xl leading-snug font-medium tracking-tight text-balance">
				{site.chat.emptyThread}
			</p>
		</div>
	);
}

function TimelineRow({
	item,
	openedAt,
	onRetry,
	onDiscard,
}: {
	item: TimelineItem;
	openedAt: number;
	onRetry: (clientId: string) => void;
	onDiscard: (clientId: string) => void;
}) {
	if (item.type === "day") {
		return (
			<li className="flex items-center gap-3 py-1">
				<span className="h-px flex-1 bg-line" />
				<time
					dateTime={item.date.toISOString().slice(0, 10)}
					className="label text-[0.6875rem]"
				>
					{dayLabel(item.date, new Date())}
				</time>
				<span className="h-px flex-1 bg-line" />
			</li>
		);
	}

	const { mine, messages } = item;
	const first = messages[0];
	const last = messages[messages.length - 1];
	if (!first || !last) return null;

	return (
		<li
			className={`flex items-end gap-2 ${mine ? "justify-end pl-8 sm:pl-16" : "pr-8 sm:pr-16"}`}
		>
			{!mine && <SupportAvatar className="mb-6 size-8" />}
			<div
				className={`flex min-w-0 flex-col ${mine ? "items-end" : "items-start"}`}
			>
				{!mine && (
					<p className="mb-1 ml-1 font-mono text-[0.6875rem] text-ink-2">
						{first.sender.name}
						<span className="text-ink-2/60"> · Support</span>
					</p>
				)}
				<ul
					className={`flex min-w-0 max-w-full flex-col gap-0.5 ${mine ? "items-end" : "items-start"}`}
				>
					{messages.map((m, i) => (
						<Bubble
							key={m.clientId ?? m.id}
							message={m}
							mine={mine}
							position={
								messages.length === 1
									? "single"
									: i === 0
										? "first"
										: i === messages.length - 1
											? "last"
											: "middle"
							}
							animate={
								Boolean(m.local) || Date.parse(m.createdAt) > openedAt - 1000
							}
							onRetry={onRetry}
							onDiscard={onDiscard}
						/>
					))}
				</ul>
				{!last.local && (
					<time
						dateTime={last.createdAt}
						className={`mt-1 font-mono text-[0.6875rem] text-ink-2/80 ${mine ? "mr-1" : "ml-1"}`}
					>
						{timeLabel(new Date(last.createdAt))}
					</time>
				)}
			</div>
		</li>
	);
}

type Position = "single" | "first" | "middle" | "last";

/** Tighten the corners on the side where bubbles of one group touch. */
function corners(mine: boolean, pos: Position): string {
	if (pos === "single") return "";
	const side = mine
		? { top: "rounded-tr-[4px]", bottom: "rounded-br-[4px]" }
		: { top: "rounded-tl-[4px]", bottom: "rounded-bl-[4px]" };
	if (pos === "first") return side.bottom;
	if (pos === "last") return side.top;
	return `${side.top} ${side.bottom}`;
}

function Bubble({
	message,
	mine,
	position,
	animate,
	onRetry,
	onDiscard,
}: {
	message: ThreadMessage;
	mine: boolean;
	position: Position;
	animate: boolean;
	onRetry: (clientId: string) => void;
	onDiscard: (clientId: string) => void;
}) {
	const local = message.local;
	const failed = local?.status === "failed";
	const created = new Date(message.createdAt);
	const tone = mine
		? failed
			? "border-error/50 bg-error/10"
			: "border-accent/25 bg-accent/[0.09]"
		: "border-line bg-surface";

	return (
		<li
			className={`flex max-w-full flex-col ${mine ? "items-end" : "items-start"} ${animate ? "msg-in" : ""}`}
		>
			<div
				title={created.toLocaleString()}
				className={`max-w-full rounded-[14px] border px-3.5 py-2 text-[0.9375rem] leading-relaxed whitespace-pre-wrap text-ink [overflow-wrap:anywhere] ${tone} ${corners(mine, position)} ${local?.status === "pending" ? "opacity-70" : ""}`}
			>
				{message.body}
			</div>
			{local?.status === "pending" && (
				<p className="mt-1 mr-1 font-mono text-[0.6875rem] text-ink-2">
					{local.attempts > 0 ? "Not delivered yet — retrying…" : "Sending…"}
				</p>
			)}
			{failed && message.clientId && (
				<FailedActions
					error={local.error}
					onRetry={() => message.clientId && onRetry(message.clientId)}
					onDiscard={() => message.clientId && onDiscard(message.clientId)}
				/>
			)}
		</li>
	);
}

function FailedActions({
	error,
	onRetry,
	onDiscard,
}: {
	error: string | null;
	onRetry: () => void;
	onDiscard: () => void;
}) {
	return (
		<div className="mt-1 flex flex-wrap items-center justify-end gap-x-1 text-[0.75rem]">
			<span className="mr-1 text-error" role="alert">
				Not sent{error ? ` — ${error}` : ""}
			</span>
			<button
				type="button"
				onClick={onRetry}
				className="min-h-11 rounded-md px-2 font-medium text-ink underline-offset-4 hover:underline"
			>
				Retry
			</button>
			<button
				type="button"
				onClick={onDiscard}
				className="min-h-11 rounded-md px-2 text-ink-2 underline-offset-4 hover:text-ink hover:underline"
			>
				Delete
			</button>
		</div>
	);
}

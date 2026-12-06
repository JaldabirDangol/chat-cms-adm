import type { Attachment, Message } from "@lqz/chat-core/api/schemas";
import type { ThreadMessage } from "@lqz/chat-core/chat/outbox";
import {
	buildTimeline,
	dayLabel,
	type TimelineItem,
	timeLabel,
} from "@lqz/chat-core/chat/timeline";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { fitImage, formatBytes } from "./attachments";
import {
	ArrowDownIcon,
	CheckDoubleIcon,
	DownloadIcon,
	FileIcon,
} from "./icons";
import { TypingIndicator } from "./TypingIndicator";

const NEAR_BOTTOM_PX = 120;
/** "At the bottom" for read receipts: stricter than the auto-scroll zone. */
const AT_BOTTOM_PX = 48;

type Props = {
	messages: ThreadMessage[];
	/** The viewer: their own new messages always scroll into view. */
	myId: string;
	/** Which messages sit on "our" (right) side. */
	isOurs: (m: Message) => boolean;
	/** Avatar beside the other side's groups. */
	otherAvatar: (m: Message) => ReactNode;
	/** Small label above a group (sender name), or null. */
	groupLabel?: (m: Message, ours: boolean) => ReactNode;
	/** Our message that the other side has read. */
	seenId?: string | null;
	/** Names of people on the other side who are typing. */
	typing?: readonly string[];
	typingAvatar?: ReactNode;
	/** Shown instead of the log when there are no messages. */
	empty: ReactNode;
	/** Label at the top of fully loaded history. */
	startLabel?: string;
	hasMore: boolean;
	loadingOlder: boolean;
	olderError: boolean;
	onLoadOlder: () => void;
	onRetry: (clientId: string) => void;
	onDiscard: (clientId: string) => void;
	/** Whether the reader is at the bottom (drives read receipts). */
	onAtBottomChange?: (atBottom: boolean) => void;
};

export function MessageList({
	messages,
	myId,
	isOurs,
	otherAvatar,
	groupLabel,
	seenId = null,
	typing = [],
	typingAvatar,
	empty,
	startLabel = "Start of your conversation",
	hasMore,
	loadingOlder,
	olderError,
	onLoadOlder,
	onRetry,
	onDiscard,
	onAtBottomChange,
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
		() => buildTimeline(messages, isOurs),
		[messages, isOurs],
	);
	const atBottom = useRef<boolean | null>(null);
	const reportBottom = useCallback(() => {
		const el = scroller.current;
		if (!el) return;
		const now = el.scrollHeight - el.scrollTop - el.clientHeight < AT_BOTTOM_PX;
		if (now !== atBottom.current) {
			atBottom.current = now;
			onAtBottomChange?.(now);
		}
	}, [onAtBottomChange]);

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
		reportBottom();
	}, [messages, myId, scrollToBottom, reportBottom]);

	// Keep the typing bubble in view when the reader is at the bottom.
	const typingKey = typing.join("|");
	useLayoutEffect(() => {
		if (typingKey && nearBottom.current) scrollToBottom(true);
	}, [typingKey, scrollToBottom]);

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
		reportBottom();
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
						<p className="label mb-4 text-center text-ink-2/70">{startLabel}</p>
					) : null}

					{messages.length === 0 ? (
						<div
							role="log"
							aria-live="polite"
							aria-label="Messages"
							className="flex flex-1 flex-col"
						>
							{empty}
						</div>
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
									otherAvatar={otherAvatar}
									groupLabel={groupLabel}
									seenId={seenId}
									onRetry={onRetry}
									onDiscard={onDiscard}
								/>
							))}
						</ol>
					)}
					{typing.length > 0 && (
						<div className="mt-4">
							<TypingIndicator names={typing} avatar={typingAvatar} />
						</div>
					)}
					<p className="sr-only" aria-live="polite">
						{typing.length > 0 ? `${typing.join(", ")} typing` : ""}
					</p>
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

function TimelineRow({
	item,
	openedAt,
	otherAvatar,
	groupLabel,
	seenId,
	onRetry,
	onDiscard,
}: {
	item: TimelineItem;
	openedAt: number;
	otherAvatar: (m: Message) => ReactNode;
	groupLabel?: (m: Message, ours: boolean) => ReactNode;
	seenId: string | null;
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
	const label = groupLabel?.(first, mine);

	return (
		<li
			className={`flex items-end gap-2 ${mine ? "justify-end pl-8 sm:pl-16" : "pr-8 sm:pr-16"}`}
		>
			{!mine && <span className="mb-6 shrink-0">{otherAvatar(first)}</span>}
			<div
				className={`flex min-w-0 flex-col ${mine ? "items-end" : "items-start"}`}
			>
				{label && (
					<p
						className={`mb-1 tabular-nums text-[0.6875rem] text-ink-2 ${mine ? "mr-1" : "ml-1"}`}
					>
						{label}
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
							seen={!m.local && m.id === seenId && m.id !== last.id}
							onRetry={onRetry}
							onDiscard={onDiscard}
						/>
					))}
				</ul>
				{!last.local && (
					<p
						className={`mt-1 flex items-center gap-2 tabular-nums text-[0.6875rem] text-ink-2/80 ${mine ? "mr-1" : "ml-1"}`}
					>
						<time dateTime={last.createdAt}>
							{timeLabel(new Date(last.createdAt))}
						</time>
						{last.id === seenId && <SeenMark />}
					</p>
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

/** "Seen": the other side has read up to here. Ticks as icons, not emoji. */
function SeenMark() {
	return (
		<span className="inline-flex items-center gap-1 text-accent-2">
			<CheckDoubleIcon className="size-3.5" />
			Seen
		</span>
	);
}

function Bubble({
	message,
	mine,
	position,
	animate,
	seen,
	onRetry,
	onDiscard,
}: {
	message: ThreadMessage;
	mine: boolean;
	position: Position;
	animate: boolean;
	seen: boolean;
	onRetry: (clientId: string) => void;
	onDiscard: (clientId: string) => void;
}) {
	const local = message.local;
	const failed = local?.status === "failed";
	const created = new Date(message.createdAt);
	const tone = mine
		? failed
			? "border-error/50 bg-error/10"
			: "border-violet/70 bg-violet/40"
		: "border-line bg-surface";

	return (
		<li
			className={`flex max-w-full flex-col ${mine ? "items-end" : "items-start"} ${animate ? "msg-in" : ""}`}
		>
			{message.attachments.length > 0 && (
				<Attachments
					items={message.attachments}
					mine={mine}
					dim={local?.status === "pending"}
					title={created.toLocaleString()}
				/>
			)}
			{message.body && (
				<div
					title={created.toLocaleString()}
					className={`max-w-full rounded-[18px] border px-3.5 py-2 text-[0.9375rem] leading-relaxed whitespace-pre-wrap text-ink [overflow-wrap:anywhere] ${tone} ${corners(mine, position)} ${local?.status === "pending" ? "opacity-70" : ""} ${message.attachments.length > 0 ? "mt-0.5" : ""}`}
				>
					{message.body}
				</div>
			)}
			{seen && (
				<p className="mt-1 mr-1 tabular-nums text-[0.6875rem]">
					<SeenMark />
				</p>
			)}
			{local?.status === "pending" && (
				<p className="mt-1 mr-1 tabular-nums text-[0.6875rem] text-ink-2">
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

/** Images inline (open full size in a new tab), other files as download cards. */
function Attachments({
	items,
	mine,
	dim,
	title,
}: {
	items: readonly Attachment[];
	mine: boolean;
	dim: boolean;
	title: string;
}) {
	const images = items.filter((a) => a.kind === "image");
	const files = items.filter((a) => a.kind !== "image");
	return (
		<div
			title={title}
			className={`flex max-w-full flex-col gap-0.5 ${mine ? "items-end" : "items-start"} ${dim ? "opacity-70" : ""}`}
		>
			{images.length > 0 && (
				<div
					className={`flex max-w-[min(100%,30rem)] flex-wrap gap-0.5 ${mine ? "justify-end" : ""}`}
				>
					{images.map((a) => {
						const box = fitImage(
							a.width,
							a.height,
							images.length > 1 ? 150 : 260,
						);
						return (
							<a
								key={a.id}
								href={a.url}
								target="_blank"
								rel="noopener noreferrer"
								aria-label={`Open image ${a.name}`}
								className="block overflow-hidden rounded-[14px] border border-line bg-bg-2"
							>
								<img
									src={a.url}
									alt={a.name}
									loading="lazy"
									decoding="async"
									width={box?.width}
									height={box?.height}
									className={`block h-auto max-w-full object-cover ${box ? "" : "max-h-64 w-auto"}`}
									style={
										box
											? { aspectRatio: `${box.width} / ${box.height}` }
											: undefined
									}
								/>
							</a>
						);
					})}
				</div>
			)}
			{files.map((a) => (
				<a
					key={a.id}
					href={a.url}
					download={a.name}
					className="group flex max-w-72 min-w-0 items-center gap-3 rounded-[14px] border border-line bg-surface py-2 pr-3 pl-2 transition-colors hover:border-line-strong"
				>
					<span className="grid size-10 shrink-0 place-items-center rounded-lg bg-bg-2 text-ink-2">
						<FileIcon />
					</span>
					<span className="min-w-0 flex-1">
						<span className="block truncate text-[0.875rem] text-ink">
							{a.name}
						</span>
						<span className="block tabular-nums text-[0.6875rem] text-ink-2">
							{formatBytes(a.size)}
						</span>
					</span>
					<span className="text-ink-2 transition-colors group-hover:text-ink">
						<DownloadIcon />
						<span className="sr-only">Download</span>
					</span>
				</a>
			))}
		</div>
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

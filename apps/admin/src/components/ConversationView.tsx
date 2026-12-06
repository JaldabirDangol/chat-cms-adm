import { isApiError } from "@lqz/chat-core/api/client";
import {
	agentMessages,
	assignConversation,
	markAgentRead,
} from "@lqz/chat-core/api/endpoints";
import type {
	Attachment,
	Conversation,
	Message,
} from "@lqz/chat-core/api/schemas";
import { threadView } from "@lqz/chat-core/chat/outbox";
import { seenMessageId } from "@lqz/chat-core/chat/receipts";
import {
	useDocumentVisible,
	useMarkRead,
} from "@lqz/chat-core/chat/useMarkRead";
import { useThread } from "@lqz/chat-core/chat/useThread";
import { useTypingSender } from "@lqz/chat-core/chat/useTyping";
import { Avatar } from "@lqz/chat-ui/Avatar";
import { Composer } from "@lqz/chat-ui/Composer";
import { Drawer } from "@lqz/chat-ui/Drawer";
import { ChevronLeftIcon, PanelRightIcon } from "@lqz/chat-ui/icons";
import { MessageList } from "@lqz/chat-ui/MessageList";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	applyConversation,
	findInLists,
	patchConversation,
} from "#/lib/inboxCache";
import {
	conversationQuery,
	customerQuery,
	inboxKeys,
} from "#/lib/inboxQueries";
import { shortcutFor } from "#/lib/shortcuts";
import { AssigneePicker } from "./AssigneePicker";
import { CustomerPanel } from "./CustomerPanel";
import { useCustomerOnline, useInbox } from "./InboxProvider";
import { NotesButton } from "./NotesButton";
import { ScamBadge, ScamBanner } from "./ScamAlert";

const isAgentMessage = (m: Message) => m.sender.role === "agent";
const customerAvatar = (m: Message) => (
	<Avatar name={m.sender.name} src={m.sender.avatarUrl} className="size-8" />
);

export function ConversationView({
	conversationId,
}: {
	conversationId: string;
}) {
	const { user } = useInbox();
	const qc = useQueryClient();
	const conversation = useQuery({
		...conversationQuery(user.id, conversationId),
		// Open instantly from the list row; refresh in the background.
		initialData: () => findInLists(qc, user.id, conversationId),
		initialDataUpdatedAt: 0,
	});

	if (conversation.data) {
		return <Thread conversation={conversation.data} />;
	}
	if (conversation.isPending) return <ThreadSkeleton />;
	const notFound =
		isApiError(conversation.error) && conversation.error.status === 404;
	return (
		<ThreadMessage
			title={
				notFound ? "Conversation not found" : "Couldn’t open this conversation"
			}
			text={
				notFound
					? "It may have been removed, or the link is wrong."
					: "The chat service didn’t answer. Check that the API is running."
			}
			retry={
				notFound
					? undefined
					: {
							onClick: () => void conversation.refetch(),
							busy: conversation.isFetching,
						}
			}
		/>
	);
}

function Thread({ conversation }: { conversation: Conversation }) {
	const { user, realtime, typing, outbox, onReconnect, composer } = useInbox();
	const qc = useQueryClient();
	const search = useSearch({ from: "/_inbox" });
	const id = conversation.id;
	const uid = user.id;
	const [details, setDetails] = useState(false);
	const [actionError, setActionError] = useState<string | null>(null);
	const api = useMemo(() => agentMessages(id), [id]);
	const { reconcile } = outbox;

	const thread = useThread({
		queryKey: inboxKeys.thread(uid, id),
		api,
		onIngest: (incoming) => reconcile(incoming),
	});
	const { catchUpNow } = thread;
	useEffect(
		() => onReconnect(() => void catchUpNow()),
		[onReconnect, catchUpNow],
	);

	// --- Actions --------------------------------------------------------------
	const onActionDone = (c: Conversation) => {
		setActionError(null);
		applyConversation(qc, uid, c);
		void qc.invalidateQueries({ queryKey: inboxKeys.counts(uid) });
	};
	const onActionError = (e: unknown) =>
		setActionError(
			isApiError(e) && !e.isUnavailable
				? e.message
				: "Couldn’t reach the chat service. Try again.",
		);
	const assign = useMutation({
		mutationFn: (agentId: string | null) => assignConversation(id, agentId),
		onSuccess: onActionDone,
		onError: onActionError,
	});
	// --- a / Enter ---------------------------------------------------------------
	const keys = useRef({ assignToMe: () => {}, busy: false });
	keys.current = {
		assignToMe: () => {
			if (conversation.assignedAgent?.id !== uid) assign.mutate(uid);
		},
		busy: assign.isPending,
	};
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const action = shortcutFor(e);
			if (!action) return;
			if (action === "focusComposer") {
				e.preventDefault();
				composer.current?.focus();
			} else if (action === "assignToMe" && !keys.current.busy) {
				e.preventDefault();
				keys.current.assignToMe();
			}
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [composer]);

	// --- Typing -------------------------------------------------------------------
	const sendFrame = realtime.send;
	const typingSender = useTypingSender(
		useCallback(
			(isTyping: boolean) =>
				void sendFrame({ type: "typing", conversationId: id, isTyping }),
			[sendFrame, id],
		),
	);
	const typists = typing.inConversation(id, uid);
	const typingNames = typists.map((t) => t.name);
	const customerTyping = typists.some((t) => t.role === "customer");

	const send = useCallback(
		(text: string, attachments: Attachment[]) => {
			typingSender.stop();
			return outbox.enqueue(text, id, attachments);
		},
		[typingSender, outbox.enqueue, id],
	);

	// --- Read receipts ------------------------------------------------------------
	const visible = useDocumentVisible();
	const [atBottom, setAtBottom] = useState(true);
	useMarkRead({
		conversationId: id,
		messages: thread.confirmed,
		isOurs: isAgentMessage,
		serverMarker: conversation.agentLastReadMessageId,
		active: visible && atBottom && thread.thread.isSuccess,
		post: (messageId) => markAgentRead(id, messageId),
		onMarked: (messageId) => {
			patchConversation(qc, uid, id, (c) => ({
				...c,
				agentLastReadMessageId: messageId,
				unreadCount: 0,
			}));
			void qc.invalidateQueries({ queryKey: inboxKeys.counts(uid) });
		},
	});
	const seenId = useMemo(
		() =>
			seenMessageId(
				thread.confirmed,
				isAgentMessage,
				conversation.customerLastReadMessageId,
			),
		[thread.confirmed, conversation.customerLastReadMessageId],
	);

	const messages = useMemo(
		() => threadView(thread.confirmed, outbox.outbox, user, id),
		[thread.confirmed, outbox.outbox, user, id],
	);
	const groupLabel = useCallback(
		(m: Message, ours: boolean) =>
			ours && m.sender.id !== uid ? m.sender.name : null,
		[uid],
	);

	const c = conversation.customer;
	const online = useCustomerOnline(c.id);
	const profile = useQuery({
		...customerQuery(uid, c.id),
		enabled: c.scamAlert,
	});
	const busy = assign.isPending;

	return (
		<div className="view-in flex min-w-0 flex-1">
			<section
				aria-label={`Conversation with ${c.name}`}
				className="flex min-w-0 flex-1 flex-col"
			>
				<header className="flex h-14 shrink-0 items-center gap-1 border-b border-line pr-1 pl-0.5 sm:h-16 sm:gap-3 sm:pr-4 sm:pl-4">
					<Link
						to="/"
						search={{ view: search.view }}
						aria-label="Back to conversations"
						className="grid size-11 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-surface hover:text-ink md:hidden"
					>
						<ChevronLeftIcon />
					</Link>
					{/* Tapping who you're talking to opens their details (below xl). */}
					<button
						type="button"
						onClick={() => setDetails(true)}
						aria-label={`${c.nickname ?? c.name}: customer details`}
						aria-expanded={details}
						className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-md text-left sm:gap-3 xl:pointer-events-none"
					>
						<Avatar
							name={c.name}
							src={c.avatarUrl}
							className="size-9"
							online={online || undefined}
						/>
						<span className="min-w-0 flex-1">
							<span
								className={`flex min-w-0 items-center gap-1.5 font-display text-[0.95rem] font-semibold tracking-tight ${c.scamAlert ? "text-error" : ""}`}
							>
								<span className="truncate">
									{c.nickname ?? c.name}
									{c.nickname && (
										<span className="hidden font-sans text-[0.8125rem] font-normal text-ink-2 sm:inline">
											{" "}
											· {c.name}
										</span>
									)}
								</span>
								{c.scamAlert && <ScamBadge />}
							</span>
							<StatusLine
								typing={customerTyping}
								online={online}
								email={c.email}
							/>
						</span>
					</button>
					<NotesButton conversation={conversation} />
					<AssigneePicker
						assignee={conversation.assignedAgent}
						busy={busy}
						onAssign={(agentId) => assign.mutate(agentId)}
					/>
					<button
						type="button"
						onClick={() => setDetails(true)}
						aria-label="Customer details"
						aria-expanded={details}
						className="hidden size-11 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-surface hover:text-ink sm:grid xl:hidden"
					>
						<PanelRightIcon />
					</button>
				</header>

				{c.scamAlert && <ScamBanner alert={profile.data?.notes.scamAlert} />}

				{actionError && (
					<p
						role="alert"
						className="flex items-center justify-between gap-3 border-b border-line bg-error/10 px-4 py-2 text-sm text-ink"
					>
						{actionError}
						<button
							type="button"
							onClick={() => setActionError(null)}
							className="min-h-9 shrink-0 tabular-nums text-xs text-ink-2 hover:text-ink"
						>
							Dismiss
						</button>
					</p>
				)}

				{thread.thread.isPending ? (
					<MessagesSkeleton />
				) : thread.thread.isError ? (
					<ThreadMessage
						title="Couldn’t load messages"
						text="The chat service didn’t answer."
						retry={{
							onClick: () => void thread.thread.refetch(),
							busy: thread.thread.isFetching,
						}}
					/>
				) : (
					<MessageList
						messages={messages}
						myId={uid}
						isOurs={isAgentMessage}
						otherAvatar={customerAvatar}
						groupLabel={groupLabel}
						seenId={seenId}
						typing={typingNames}
						typingAvatar={
							customerTyping ? (
								<span className="mb-6">
									<Avatar name={c.name} src={c.avatarUrl} className="size-8" />
								</span>
							) : undefined
						}
						empty={
							<p className="label m-auto py-12 text-center">
								No messages in this conversation yet
							</p>
						}
						startLabel="Start of the conversation"
						hasMore={thread.hasMore}
						loadingOlder={thread.loadingOlder}
						olderError={thread.olderError}
						onLoadOlder={thread.loadOlder}
						onRetry={outbox.retry}
						onDiscard={outbox.discard}
						onAtBottomChange={setAtBottom}
					/>
				)}
				<Composer
					handle={composer}
					onSend={send}
					label={`Reply to ${c.name}`}
					placeholder={`Reply to ${c.name.split(/\s+/)[0] ?? c.name}…`}
					onDraftChange={(hasText) => typingSender.input(hasText)}
					onStopTyping={() => typingSender.stop()}
					className="bg-bg"
				/>
			</section>

			<aside
				aria-label="Customer details"
				className="pane-scroll hidden w-[300px] shrink-0 overflow-y-auto border-l border-line bg-bg-2 xl:block"
			>
				<CustomerPanel conversation={conversation} />
			</aside>
			<Drawer
				open={details}
				title="Customer details"
				onClose={() => setDetails(false)}
			>
				<CustomerPanel conversation={conversation} />
			</Drawer>
		</div>
	);
}

/**
 * Under the name: typing, presence, then email. Phones skip the email so the
 * header stays one clean line when the customer isn't online.
 */
function StatusLine({
	typing,
	online,
	email,
}: {
	typing: boolean;
	online: boolean;
	email: string;
}) {
	return (
		<span
			className={`truncate tabular-nums text-[0.6875rem] text-ink-2 ${typing || online ? "block" : "hidden sm:block"}`}
		>
			{typing ? (
				<span className="text-accent-2">typing…</span>
			) : (
				<>
					{online && <span className="text-success">Online</span>}
					<span className="hidden sm:inline">
						{online && " · "}
						{email}
					</span>
				</>
			)}
		</span>
	);
}

function MessagesSkeleton() {
	return (
		<div
			className="flex flex-1 flex-col justify-end gap-3 p-5"
			aria-busy="true"
		>
			<output className="sr-only">Loading messages…</output>
			<div className="flex items-end gap-2">
				<div className="skeleton size-8 rounded-full" />
				<div className="skeleton h-14 w-3/5 rounded-[14px]" />
			</div>
			<div className="skeleton ml-auto h-10 w-2/5 rounded-[14px]" />
			<div className="flex items-end gap-2">
				<div className="skeleton size-8 rounded-full" />
				<div className="skeleton h-10 w-1/3 rounded-[14px]" />
			</div>
		</div>
	);
}

function ThreadSkeleton() {
	return (
		<div className="flex min-w-0 flex-1 flex-col">
			<div className="flex h-16 items-center gap-3 border-b border-line px-4">
				<div className="skeleton size-9 rounded-full" />
				<div className="space-y-2">
					<div className="skeleton h-3 w-36 rounded-sm" />
					<div className="skeleton h-2 w-24 rounded-sm" />
				</div>
			</div>
			<MessagesSkeleton />
		</div>
	);
}

function ThreadMessage({
	title,
	text,
	retry,
}: {
	title: string;
	text: string;
	retry?: { onClick: () => void; busy: boolean };
}) {
	const search = useSearch({ from: "/_inbox" });
	return (
		<div className="flex flex-1 items-center justify-center p-8" role="alert">
			<div className="max-w-sm">
				<p className="label flex items-center gap-2">
					<span className="size-1.5 rounded-full bg-error" />
					Error
				</p>
				<p className="mt-3 font-display text-xl font-bold tracking-tight">
					{title}
				</p>
				<p className="mt-2 text-sm leading-relaxed text-ink-2">{text}</p>
				<div className="mt-6 flex flex-wrap gap-3">
					{retry && (
						<button
							type="button"
							onClick={retry.onClick}
							disabled={retry.busy}
							className="inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-sm font-medium text-bg hover:bg-accent-hi disabled:opacity-60"
						>
							{retry.busy ? "Trying again…" : "Try again"}
						</button>
					)}
					<Link
						to="/"
						search={{ view: search.view }}
						className="inline-flex min-h-11 items-center rounded-md border border-line-strong px-4 text-sm text-ink hover:border-ink-2"
					>
						Back to the inbox
					</Link>
				</div>
			</div>
		</div>
	);
}

import type { ConnectionState } from "@lqz/chat-core/realtime";
import { SupportAvatar } from "@lqz/chat-ui/Avatar";
import { ChevronLeftIcon, ImageIcon, PanelRightIcon } from "@lqz/chat-ui/icons";
import { Link } from "@tanstack/react-router";
import { NoteButton } from "./NoteButton";
import { PayoutTagButton } from "./PayoutTagButton";

/**
 * Thread header, like the agent inbox's: back to the website (phones), who you
 * are talking to with their status, and the details panel toggle (below 1280 px).
 */
export function ChatHeader({
	userId,
	supportName,
	connection,
	hasConnected,
	agentsOnline,
	detailsOpen,
	onOpenDetails,
}: {
	userId: string;
	/** SUPPORT_NAME from the API. */
	supportName: string;
	connection: ConnectionState;
	hasConnected: boolean;
	/** Whether any agent is connected; null while unknown. */
	agentsOnline: boolean | null;
	detailsOpen: boolean;
	onOpenDetails: () => void;
}) {
	return (
		<header className="flex h-16 shrink-0 items-center gap-2 border-b border-line pr-2 pl-1 sm:gap-3 sm:pr-4 sm:pl-4">
			<Link
				to="/"
				aria-label="Back to the website"
				className="grid size-11 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-surface hover:text-ink md:hidden"
			>
				<ChevronLeftIcon />
			</Link>
			<SupportAvatar className="size-9" />
			<div className="min-w-0 flex-1">
				<h2 className="truncate font-display text-[0.95rem] font-semibold tracking-tight">
					{supportName}
				</h2>
				<ConnectionStatus
					state={connection}
					hasConnected={hasConnected}
					agentsOnline={agentsOnline}
				/>
			</div>
			<PayoutTagButton userId={userId} />
			<NoteButton userId={userId} />
			<Link
				to="/chat/gallery"
				aria-label="Gallery"
				title="Gallery"
				className="grid size-11 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-surface hover:text-ink md:hidden"
			>
				<ImageIcon />
			</Link>
			<button
				type="button"
				onClick={onOpenDetails}
				aria-label="Chat details and settings"
				aria-expanded={detailsOpen}
				className="grid size-11 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-surface hover:text-ink xl:hidden"
			>
				<PanelRightIcon />
			</button>
		</header>
	);
}

/**
 * One status line. While our own connection is healthy it shows whether the
 * support team is connected right now (truthful: "away" means no agent has
 * the inbox open, not that messages are lost — they wait in the thread).
 * Connection problems take precedence because they affect delivery.
 */
export function ConnectionStatus({
	state,
	hasConnected,
	agentsOnline,
}: {
	state: ConnectionState;
	hasConnected: boolean;
	agentsOnline: boolean | null;
}) {
	const view =
		state === "online"
			? agentsOnline === true
				? {
						dot: "bg-success",
						text: "Support online",
						title: "Connected · a team member is online now",
					}
				: agentsOnline === false
					? {
							dot: "bg-ink-2",
							text: "Support away — we’ll reply here",
							title:
								"Connected · nobody from the team is online right now; your message waits in this thread",
						}
					: { dot: "bg-success", text: "Connected", title: "Connected" }
			: state === "offline"
				? {
						dot: "bg-error",
						text: "Offline — retrying",
						title: "No connection to the chat service",
					}
				: hasConnected
					? {
							dot: "bg-warning animate-pulse",
							text: "Reconnecting…",
							title: "Connection lost — reconnecting",
						}
					: {
							dot: "bg-ink-2 animate-pulse",
							text: "Connecting…",
							title: "Connecting to the chat service",
						};
	return (
		<output
			title={view.title}
			className="mt-0.5 flex min-w-0 items-center gap-1.5 tabular-nums text-[0.6875rem] tracking-[0.04em] text-ink-2"
		>
			<span className="sr-only">Status: </span>
			<span
				aria-hidden="true"
				className={`inline-block size-1.5 rounded-full ${view.dot}`}
			/>
			<span className="truncate">{view.text}</span>
		</output>
	);
}

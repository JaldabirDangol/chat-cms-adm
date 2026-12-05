import { useEffect, useId, useRef, useState } from "react";
import type { User } from "#/lib/api/schemas";
import type { PermissionState } from "#/lib/chat/useNotifications";
import type { ConnectionState } from "#/lib/realtime";
import { Avatar, SupportAvatar } from "./Avatar";
import { BellIcon, BellOffIcon } from "./icons";

export function ChatHeader({
	user,
	connection,
	hasConnected,
	permission,
	onEnableNotifications,
	onSignOut,
	signingOut,
}: {
	user: User;
	connection: ConnectionState;
	hasConnected: boolean;
	permission: PermissionState;
	onEnableNotifications: () => void;
	onSignOut: () => void;
	signingOut: boolean;
}) {
	return (
		<header className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-3 sm:px-4">
			<SupportAvatar className="size-10" />
			<div className="min-w-0 flex-1">
				<h1 className="truncate font-display text-[0.95rem] font-semibold tracking-tight">
					Lucy Queen Zone Support
				</h1>
				<ConnectionStatus state={connection} hasConnected={hasConnected} />
			</div>
			<NotificationControl
				permission={permission}
				onEnable={onEnableNotifications}
			/>
			<UserMenu user={user} onSignOut={onSignOut} signingOut={signingOut} />
		</header>
	);
}

/** Connection to the chat service — not agent presence. */
function ConnectionStatus({
	state,
	hasConnected,
}: {
	state: ConnectionState;
	hasConnected: boolean;
}) {
	const view =
		state === "online"
			? { dot: "bg-success", text: "Connected" }
			: state === "offline"
				? { dot: "bg-error", text: "Offline — retrying" }
				: hasConnected
					? { dot: "bg-warning animate-pulse", text: "Reconnecting…" }
					: { dot: "bg-ink-2 animate-pulse", text: "Connecting…" };
	return (
		<output className="mt-0.5 flex items-center gap-1.5 font-mono text-[0.6875rem] tracking-[0.04em] text-ink-2">
			<span className="sr-only">Connection: </span>
			<span
				aria-hidden="true"
				className={`inline-block size-1.5 rounded-full ${view.dot}`}
			/>
			{view.text}
		</output>
	);
}

function NotificationControl({
	permission,
	onEnable,
}: {
	permission: PermissionState;
	onEnable: () => void;
}) {
	const [showHelp, setShowHelp] = useState(false);
	const helpId = useId();
	const ref = useOutsideClose(showHelp, () => setShowHelp(false));

	if (permission === "unsupported" || permission === "granted") return null;

	if (permission === "default") {
		return (
			<button
				type="button"
				onClick={onEnable}
				className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md px-2 text-ink-2 transition-colors hover:bg-surface hover:text-ink sm:px-3"
				title="Get a notification when the team replies while this tab is in the background"
			>
				<BellIcon />
				<span className="sr-only sm:not-sr-only sm:text-xs">
					Enable notifications
				</span>
			</button>
		);
	}

	return (
		<div ref={ref} className="relative">
			<button
				type="button"
				aria-expanded={showHelp}
				aria-controls={helpId}
				onClick={() => setShowHelp((v) => !v)}
				className="grid min-h-11 min-w-11 place-items-center rounded-md text-ink-2 transition-colors hover:bg-surface hover:text-ink"
			>
				<BellOffIcon />
				<span className="sr-only">Notifications are blocked</span>
			</button>
			<div
				id={helpId}
				hidden={!showHelp}
				className="enter absolute top-full right-0 z-10 mt-2 w-64 rounded-md border border-line-strong bg-surface p-4 text-sm leading-relaxed text-ink-2 shadow-2xl shadow-black/40"
			>
				<p className="label mb-2 text-ink">Notifications blocked</p>
				Your browser is blocking notifications for this site. To turn them on,
				open the site settings (the icon left of the address bar) and allow
				notifications, then reload.
			</div>
		</div>
	);
}

function UserMenu({
	user,
	onSignOut,
	signingOut,
}: {
	user: User;
	onSignOut: () => void;
	signingOut: boolean;
}) {
	const [open, setOpen] = useState(false);
	const menuId = useId();
	const ref = useOutsideClose(open, () => setOpen(false));

	return (
		<div ref={ref} className="relative">
			<button
				type="button"
				aria-expanded={open}
				aria-controls={menuId}
				onClick={() => setOpen((v) => !v)}
				className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md px-1 transition-colors hover:bg-surface sm:pr-3 sm:pl-1.5"
			>
				<Avatar name={user.name} src={user.avatarUrl} className="size-8" />
				<span className="hidden max-w-32 truncate text-sm text-ink sm:block">
					{user.name}
				</span>
				<span className="sr-only">Account menu</span>
			</button>
			<div
				id={menuId}
				hidden={!open}
				className="enter absolute top-full right-0 z-10 mt-2 w-64 rounded-md border border-line-strong bg-surface p-1.5 shadow-2xl shadow-black/40"
			>
				<div className="px-3 py-2.5">
					<p className="label">Signed in as</p>
					<p className="mt-1.5 truncate text-sm text-ink">{user.name}</p>
					<p className="truncate text-xs text-ink-2">{user.email}</p>
				</div>
				<div className="my-1 h-px bg-line" />
				<button
					type="button"
					onClick={onSignOut}
					disabled={signingOut}
					className="flex min-h-11 w-full items-center rounded-[4px] px-3 text-left text-sm text-ink transition-colors hover:bg-bg-2 disabled:opacity-60"
				>
					{signingOut ? "Signing out…" : "Sign out"}
				</button>
			</div>
		</div>
	);
}

/** Close a popover on Escape or a click outside it. */
function useOutsideClose(open: boolean, close: () => void) {
	const ref = useRef<HTMLDivElement>(null);
	const closeRef = useRef(close);
	closeRef.current = close;
	useEffect(() => {
		if (!open) return;
		const onDown = (e: PointerEvent) => {
			if (ref.current && !ref.current.contains(e.target as Node)) {
				closeRef.current();
			}
		};
		const onKey = (e: KeyboardEvent) =>
			e.key === "Escape" && closeRef.current();
		document.addEventListener("pointerdown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("pointerdown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);
	return ref;
}

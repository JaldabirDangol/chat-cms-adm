import { Avatar } from "@lqz/chat-ui/Avatar";
import {
	BellIcon,
	BellOffIcon,
	LiveIcon,
	LogOutIcon,
	MoonIcon,
	PhoneIcon,
	WalletIcon,
	SettingsIcon,
	VolumeIcon,
	VolumeOffIcon,
} from "@lqz/chat-ui/icons";
import { ProfilePhoto } from "@lqz/chat-ui/ProfilePhoto";
import { useOutsideClose } from "@lqz/chat-ui/popover";
import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useInbox } from "./InboxProvider";

function connectionText(state: string, hasConnected: boolean) {
	if (state === "online")
		return { dot: "bg-success", text: "Online · live updates" };
	if (state === "offline")
		return { dot: "bg-error", text: "Offline — retrying" };
	return hasConnected
		? { dot: "bg-warning", text: "Reconnecting…" }
		: { dot: "bg-ink-2", text: "Connecting…" };
}

/**
 * The signed-in agent: avatar with a live-connection dot, opening a menu with
 * identity, connection state, notifications opt-in and sign out.
 */
export function AccountMenu({
	onSignOut,
	signingOut,
	placement,
}: {
	onSignOut: () => void;
	signingOut: boolean;
	placement: "rail" | "header";
}) {
	const { user, realtime, notifications, sound } = useInbox();
	const [open, setOpen] = useState(false);
	const id = useId();
	const ref = useOutsideClose(open, () => setOpen(false));
	const conn = connectionText(realtime.state, realtime.hasConnected);

	return (
		<div ref={ref} className="relative">
			<button
				type="button"
				aria-expanded={open}
				aria-controls={id}
				aria-label={`Account: ${user.name}. ${conn.text}`}
				title={conn.text}
				onClick={() => setOpen((v) => !v)}
				className="grid size-11 place-items-center rounded-md transition-colors hover:bg-surface"
			>
				<Avatar
					name={user.name}
					src={user.avatarUrl}
					className="size-8"
					online={realtime.state === "online"}
				/>
			</button>
			<div
				id={id}
				hidden={!open}
				className={`absolute z-40 w-72 rounded-md border border-line-strong bg-surface p-1.5 shadow-2xl shadow-black/50 ${placement === "rail" ? "pop-in bottom-0 left-full ml-2" : "pop-in-down top-full right-0 mt-2"}`}
			>
				<div className="px-3 py-2.5">
					<p className="label mb-2.5">Signed in as agent</p>
					<ProfilePhoto user={user}>
						<p className="truncate text-sm text-ink">{user.name}</p>
						<p className="truncate text-xs text-ink-2">{user.email}</p>
					</ProfilePhoto>
					<p className="mt-2 flex items-center gap-1.5 tabular-nums text-[0.6875rem] text-ink-2">
						<span className={`size-1.5 rounded-full ${conn.dot}`} />
						{conn.text}
					</p>
				</div>
				<div className="my-1 h-px bg-line" />
				<button
					type="button"
					role="switch"
					aria-checked={sound.enabled}
					onClick={() => sound.setEnabled(!sound.enabled)}
					className="flex min-h-11 w-full items-center gap-2.5 rounded-[4px] px-3 text-left text-sm text-ink transition-colors hover:bg-bg-2"
				>
					{sound.enabled ? (
						<VolumeIcon className="size-4" />
					) : (
						<VolumeOffIcon className="size-4" />
					)}
					<span className="flex-1">Message sound</span>
					<span className="tabular-nums text-[0.6875rem] text-ink-2">
						{sound.enabled ? "On" : "Off"}
					</span>
				</button>
				{notifications.permission === "default" && (
					<button
						type="button"
						onClick={() => void notifications.request()}
						className="flex min-h-11 w-full items-center gap-2.5 rounded-[4px] px-3 text-left text-sm text-ink transition-colors hover:bg-bg-2"
					>
						<BellIcon className="size-4" />
						Enable notifications
					</button>
				)}
				{notifications.permission === "granted" && (
					<p className="flex min-h-11 items-center gap-2.5 px-3 text-sm text-ink-2">
						<BellIcon className="size-4" />
						Notifications on (tab in background)
					</p>
				)}
				{notifications.permission === "denied" && (
					<p className="flex items-start gap-2.5 px-3 py-2.5 text-xs leading-relaxed text-ink-2">
						<BellOffIcon className="size-4 shrink-0" />
						Notifications are blocked in this browser’s site settings.
					</p>
				)}
				{placement === "header" && (
					// Phones have no rail: Quiet players, Live, Cashout, Download and Settings live here.
					<Link
						to="/quiet"
						search={(prev) => ({ view: prev.view ?? "all" })}
						onClick={() => setOpen(false)}
						className="flex min-h-11 w-full items-center gap-2.5 rounded-[4px] px-3 text-left text-sm text-ink transition-colors hover:bg-bg-2"
					>
						<MoonIcon className="size-4" />
						Quiet players
					</Link>
				)}
				{placement === "header" && (
					<Link
						to="/cashout"
						search={(prev) => ({ view: prev.view ?? "all" })}
						onClick={() => setOpen(false)}
						className="flex min-h-11 w-full items-center gap-2.5 rounded-[4px] px-3 text-left text-sm text-ink transition-colors hover:bg-bg-2"
					>
						<WalletIcon className="size-4" />
						Cashout
					</Link>
				)}
				{placement === "header" && (
					<Link
						to="/live"
						search={(prev) => ({ view: prev.view ?? "all" })}
						onClick={() => setOpen(false)}
						className="flex min-h-11 w-full items-center gap-2.5 rounded-[4px] px-3 text-left text-sm text-ink transition-colors hover:bg-bg-2"
					>
						<LiveIcon className="size-4" />
						Live
					</Link>
				)}
				{placement === "header" && (
					<Link
						to="/download"
						search={(prev) => ({ view: prev.view ?? "all" })}
						onClick={() => setOpen(false)}
						className="flex min-h-11 w-full items-center gap-2.5 rounded-[4px] px-3 text-left text-sm text-ink transition-colors hover:bg-bg-2"
					>
						<PhoneIcon className="size-4" />
						Download
					</Link>
				)}
				{placement === "header" && (
					<Link
						to="/settings"
						search={(prev) => ({ view: prev.view ?? "all" })}
						onClick={() => setOpen(false)}
						className="flex min-h-11 w-full items-center gap-2.5 rounded-[4px] px-3 text-left text-sm text-ink transition-colors hover:bg-bg-2"
					>
						<SettingsIcon className="size-4" />
						Settings
					</Link>
				)}
				<button
					type="button"
					onClick={onSignOut}
					disabled={signingOut}
					className="flex min-h-11 w-full items-center gap-2.5 rounded-[4px] px-3 text-left text-sm text-ink transition-colors hover:bg-bg-2 disabled:opacity-60"
				>
					<LogOutIcon />
					{signingOut ? "Signing out…" : "Sign out"}
				</button>
			</div>
		</div>
	);
}

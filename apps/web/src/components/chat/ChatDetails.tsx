import type { User } from "@lqz/chat-core/api/schemas";
import type { PermissionState } from "@lqz/chat-core/chat/useNotifications";
import type { ConnectionState } from "@lqz/chat-core/realtime";
import { SupportAvatar } from "@lqz/chat-ui/Avatar";
import { ProfilePhoto } from "@lqz/chat-ui/ProfilePhoto";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useSite } from "#/lib/cms/useSite";
import { navItems } from "../nav";
import { ConnectionStatus } from "./ChatHeader";
import { DeleteAccount } from "./DeleteAccount";
import { YourNote } from "./YourNote";

/**
 * Right-hand panel of the chat (the customer's counterpart of the inbox's
 * customer panel): who answers, your account, alert settings, how the chat
 * works. Always visible ≥1280 px, a drawer below.
 */
export function ChatDetails({
	supportName,
	user,
	connection,
	hasConnected,
	agentsOnline,
	permission,
	onEnableNotifications,
	soundOn,
	onToggleSound,
	onSignOut,
	signingOut,
}: {
	supportName: string;
	user: User;
	connection: ConnectionState;
	hasConnected: boolean;
	agentsOnline: boolean | null;
	permission: PermissionState;
	onEnableNotifications: () => void;
	soundOn: boolean;
	onToggleSound: () => void;
	onSignOut: () => void;
	signingOut: boolean;
}) {
	const site = useSite();
	return (
		<div className="p-5">
			<div className="flex flex-col items-center text-center">
				<SupportAvatar className="size-16" />
				<p className="mt-3 font-display text-lg font-semibold tracking-tight">
					{supportName}
				</p>
				<div className="mt-1">
					<ConnectionStatus
						state={connection}
						hasConnected={hasConnected}
						agentsOnline={agentsOnline}
					/>
				</div>
			</div>

			<Section title="Your account">
				<ProfilePhoto user={user}>
					<p className="truncate text-sm text-ink">{user.name}</p>
					<p className="truncate text-xs text-ink-2">{user.email}</p>
				</ProfilePhoto>
			</Section>

			<Section title="Note for the team">
				<YourNote userId={user.id} />
			</Section>

			<Section title="Alerts">
				<Row label="Message sound">
					<button
						type="button"
						role="switch"
						aria-checked={soundOn}
						onClick={onToggleSound}
						className="group -my-2 inline-flex min-h-11 items-center gap-2 text-ink-2 hover:text-ink"
					>
						<span className="text-xs">{soundOn ? "On" : "Off"}</span>
						<span
							aria-hidden="true"
							className={`relative h-5 w-9 rounded-full border transition-colors ${soundOn ? "border-accent bg-accent" : "border-line-strong bg-bg"}`}
						>
							<span
								className={`absolute top-0.5 size-3.5 rounded-full transition-[left,background-color] ${soundOn ? "left-4.5 bg-bg" : "left-0.5 bg-ink-2"}`}
							/>
						</span>
						<span className="sr-only">Message sound</span>
					</button>
				</Row>
				<Row label="Notifications">
					<NotificationState
						permission={permission}
						onEnable={onEnableNotifications}
					/>
				</Row>
			</Section>

			<Section title="How this chat works">
				<ul className="space-y-3">
					{site.chat.notes.map((n) => (
						<li key={n.title} className="text-sm">
							<p className="text-ink">{n.title}</p>
							<p className="mt-0.5 leading-relaxed text-ink-2">{n.summary}</p>
						</li>
					))}
				</ul>
			</Section>

			<Section title="Website" className="md:hidden">
				<ul className="flex flex-wrap gap-2">
					{navItems
						.filter((i) => i.to !== "/chat")
						.map((i) => (
							<li key={i.to}>
								<Link
									to={i.to}
									className="inline-flex min-h-11 items-center rounded-md border border-line px-4 text-sm text-ink hover:border-line-strong"
								>
									{i.label}
								</Link>
							</li>
						))}
				</ul>
			</Section>

			<div className="mt-7 border-t border-line pt-5">
				<button
					type="button"
					onClick={onSignOut}
					disabled={signingOut}
					className="inline-flex min-h-11 w-full items-center justify-center rounded-md border border-line-strong text-sm text-ink transition-colors hover:border-ink-2 disabled:opacity-60"
				>
					{signingOut ? "Signing out…" : "Sign out"}
				</button>
				<DeleteAccount />
			</div>
		</div>
	);
}

function NotificationState({
	permission,
	onEnable,
}: {
	permission: PermissionState;
	onEnable: () => void;
}) {
	if (permission === "granted") {
		return (
			<span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
				<span className="size-1.5 rounded-full bg-success" />
				On
			</span>
		);
	}
	if (permission === "unsupported") {
		return <span className="text-xs text-ink-2">Not supported here</span>;
	}
	if (permission === "denied") {
		return (
			<span
				className="text-right text-xs text-ink-2"
				title="Allow notifications in this site's browser settings, then reload."
			>
				Blocked in browser settings
			</span>
		);
	}
	return (
		<button
			type="button"
			onClick={onEnable}
			title="Get a notification when the team replies — on any page of the site, or while this tab is in the background"
			className="-my-2 min-h-11 text-xs text-accent-2 hover:underline"
		>
			Turn on
		</button>
	);
}

function Section({
	title,
	className = "",
	children,
}: {
	title: string;
	className?: string;
	children: ReactNode;
}) {
	return (
		<section className={`mt-7 border-t border-line pt-5 ${className}`}>
			<h3 className="label mb-3">{title}</h3>
			{children}
		</section>
	);
}

function Row({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex items-center justify-between gap-3 py-1.5 text-sm">
			<span className="text-ink-2">{label}</span>
			{children}
		</div>
	);
}

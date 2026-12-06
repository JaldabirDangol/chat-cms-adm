import { BrandBadge } from "@lqz/chat-ui/BrandBadge";
import { ChevronLeftIcon } from "@lqz/chat-ui/icons";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useSite } from "#/lib/cms/useSite";
import { ChatRail } from "./ChatRail";

/**
 * The chat frame, laid out like the agent inbox: rail · chat (· details panel,
 * inside the thread). Full viewport; the site header and footer are not shown
 * on /chat. Below 768 px there is no rail: each screen has its own top bar.
 */
export function ChatShell({ children }: { children: ReactNode }) {
	return (
		<div className="flex h-dvh w-full overflow-hidden bg-bg">
			<ChatRail />
			<div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
		</div>
	);
}

/** Phone-only top bar for screens without a thread header (sign-in, errors). */
export function MobileBar() {
	const site = useSite();
	return (
		<header className="flex h-14 shrink-0 items-center gap-2 border-b border-line pr-3 pl-1 md:hidden">
			<Link
				to="/"
				aria-label="Back to the website"
				className="grid size-11 place-items-center rounded-md text-ink-2 hover:bg-surface hover:text-ink"
			>
				<ChevronLeftIcon />
			</Link>
			<span className="grid size-8 place-items-center overflow-hidden rounded-full ring-1 ring-accent/35 ring-offset-2 ring-offset-bg">
				<BrandBadge className="size-full" />
			</span>
			<p className="font-display text-[0.95rem] font-semibold tracking-tight">
				{site.name}
			</p>
		</header>
	);
}

/** Centered, scrollable body for non-thread states (sign-in, errors). */
export function ShellBody({ children }: { children: ReactNode }) {
	return (
		<>
			<MobileBar />
			<div className="chat-log flex min-h-0 flex-1 flex-col overflow-y-auto">
				<div className="velvet flex flex-1 flex-col justify-center px-5 py-10 sm:px-10">
					{children}
				</div>
			</div>
		</>
	);
}

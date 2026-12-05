import { InboxIcon, LogoMark } from "@lqz/chat-ui/icons";
import { Link } from "@tanstack/react-router";
import { AccountMenu } from "./AccountMenu";

/** Narrow icon rail (tablet and desktop). Only items that work today. */
export function Rail({
	unread,
	onSignOut,
	signingOut,
}: {
	unread: number;
	onSignOut: () => void;
	signingOut: boolean;
}) {
	return (
		<nav
			aria-label="Dashboard"
			className="hidden w-16 shrink-0 flex-col items-center border-r border-line bg-bg-2 py-3 md:flex"
		>
			<span
				className="grid size-10 place-items-center rounded-[6px] border border-line bg-surface text-accent"
				title="LQZ Inbox"
			>
				<LogoMark className="size-6" />
			</span>
			<ul className="mt-6 flex flex-col gap-1">
				<li>
					<Link
						to="/"
						search={(prev) => ({ view: prev.view ?? "all" })}
						aria-current="page"
						aria-label={unread > 0 ? `Inbox, ${unread} unread` : "Inbox"}
						title="Inbox"
						className="relative grid size-11 place-items-center rounded-md bg-surface text-ink before:absolute before:top-2.5 before:bottom-2.5 before:-left-2.5 before:w-0.5 before:rounded-full before:bg-accent"
					>
						<InboxIcon />
						{unread > 0 && (
							<span
								aria-hidden="true"
								className="absolute -top-0.5 -right-0.5 grid min-w-4.5 place-items-center rounded-full bg-accent px-1 font-mono text-[0.625rem] leading-4.5 font-medium text-bg"
							>
								{unread > 99 ? "99+" : unread}
							</span>
						)}
					</Link>
				</li>
			</ul>
			<div className="mt-auto">
				<AccountMenu
					onSignOut={onSignOut}
					signingOut={signingOut}
					placement="rail"
				/>
			</div>
		</nav>
	);
}

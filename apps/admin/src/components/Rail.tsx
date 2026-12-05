import { ChartIcon, ImageIcon, InboxIcon, LogoMark } from "@lqz/chat-ui/icons";
import { RailItemBody, railItemClass, railNavClass } from "@lqz/chat-ui/Rail";
import { Link } from "@tanstack/react-router";
import { AccountMenu } from "./AccountMenu";

/** Navigation rail (tablet and desktop), shared look with the customer chat. */
export function Rail({
	section,
	unread,
	onSignOut,
	signingOut,
}: {
	section: "inbox" | "dashboard" | "gallery";
	unread: number;
	onSignOut: () => void;
	signingOut: boolean;
}) {
	return (
		<nav aria-label="Main" className={railNavClass}>
			<span
				className="grid size-10 place-items-center rounded-[6px] border border-line bg-surface text-accent"
				title="LQZ Inbox"
			>
				<LogoMark className="size-6" />
			</span>
			<ul className="mt-5 flex flex-col gap-1.5">
				<li>
					<Link
						to="/"
						search={(prev) => ({ view: prev.view ?? "all" })}
						aria-current={section === "inbox" ? "page" : undefined}
						aria-label={unread > 0 ? `Inbox, ${unread} unread` : "Inbox"}
						className={railItemClass(section === "inbox")}
					>
						<RailItemBody icon={<InboxIcon />} label="Inbox" badge={unread} />
					</Link>
				</li>
				<li>
					<Link
						to="/dashboard"
						search={(prev) => ({ view: prev.view ?? "all" })}
						aria-current={section === "dashboard" ? "page" : undefined}
						className={railItemClass(section === "dashboard")}
					>
						<RailItemBody icon={<ChartIcon />} label="Dashboard" />
					</Link>
				</li>
				<li>
					<Link
						to="/gallery"
						search={(prev) => ({ view: prev.view ?? "all" })}
						aria-current={section === "gallery" ? "page" : undefined}
						className={railItemClass(section === "gallery")}
					>
						<RailItemBody icon={<ImageIcon />} label="Gallery" />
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

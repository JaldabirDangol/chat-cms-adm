import { BrandBadge } from "@lqz/chat-ui/BrandBadge";
import {
	ChartIcon,
	DownloadIcon,
	ImageIcon,
	InboxIcon,
	LiveIcon,
	MoonIcon,
	PhoneIcon,
	SettingsIcon,
	WalletIcon,
} from "@lqz/chat-ui/icons";
import { RailItemBody, railItemClass, railNavClass } from "@lqz/chat-ui/Rail";
import { Link } from "@tanstack/react-router";
import { AccountMenu } from "./AccountMenu";

/** Navigation rail (tablet and desktop), shared look with the customer chat. */
export function Rail({
	section,
	unread,
	cashouts = 0,
	onSignOut,
	signingOut,
}: {
	section:
		| "inbox"
		| "dashboard"
		| "quiet"
		| "cashout"
		| "gallery"
		| "live"
		| "export"
		| "download"
		| "settings";
	unread: number;
	cashouts?: number;
	onSignOut: () => void;
	signingOut: boolean;
}) {
	return (
		<nav aria-label="Main" className={railNavClass}>
			<span
				className="grid size-10 place-items-center overflow-hidden rounded-full ring-1 ring-accent/35 ring-offset-2 ring-offset-bg"
				title="LQZ Inbox"
			>
				<BrandBadge className="size-full" />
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
						to="/quiet"
						search={(prev) => ({ view: prev.view ?? "all" })}
						aria-current={section === "quiet" ? "page" : undefined}
						aria-label="Quiet players"
						className={railItemClass(section === "quiet")}
					>
						<RailItemBody icon={<MoonIcon />} label="Quiet" />
					</Link>
				</li>
				<li>
					<Link
						to="/cashout"
						search={(prev) => ({ view: prev.view ?? "all" })}
						aria-current={section === "cashout" ? "page" : undefined}
						aria-label={
							cashouts > 0 ? `Cashout, ${cashouts} pending` : "Cashout"
						}
						className={railItemClass(section === "cashout")}
					>
						<RailItemBody
							icon={<WalletIcon />}
							label="Cashout"
							badge={cashouts}
						/>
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
				<li>
					<Link
						to="/live"
						search={(prev) => ({ view: prev.view ?? "all" })}
						aria-current={section === "live" ? "page" : undefined}
						className={railItemClass(section === "live")}
					>
						<RailItemBody icon={<LiveIcon />} label="Live" />
					</Link>
				</li>
				<li>
					{/* Export is for laptops (owner, 2026-12-07): rail only, not in the phone menu. */}
					<Link
						to="/export"
						search={(prev) => ({ view: prev.view ?? "all" })}
						aria-current={section === "export" ? "page" : undefined}
						className={railItemClass(section === "export")}
					>
						<RailItemBody
							icon={<DownloadIcon className="size-5" />}
							label="Export"
						/>
					</Link>
				</li>
				<li>
					<Link
						to="/download"
						search={(prev) => ({ view: prev.view ?? "all" })}
						aria-current={section === "download" ? "page" : undefined}
						aria-label="Download the Android apps"
						className={railItemClass(section === "download")}
					>
						<RailItemBody icon={<PhoneIcon />} label="Download" />
					</Link>
				</li>
				<li>
					<Link
						to="/settings"
						search={(prev) => ({ view: prev.view ?? "all" })}
						aria-current={section === "settings" ? "page" : undefined}
						className={railItemClass(section === "settings")}
					>
						<RailItemBody icon={<SettingsIcon />} label="Settings" />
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

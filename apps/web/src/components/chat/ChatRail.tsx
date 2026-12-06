import { meQuery } from "@lqz/chat-core/chat/queries";
import { BrandBadge } from "@lqz/chat-ui/BrandBadge";
import {
	ChatBubbleIcon,
	HomeIcon,
	ImageIcon,
	InfoIcon,
	RulesIcon,
} from "@lqz/chat-ui/icons";
import { RailItemBody, railItemClass, railNavClass } from "@lqz/chat-ui/Rail";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useSignOut } from "#/lib/chat/useSignOut";
import { useSite } from "#/lib/cms/useSite";
import { AccountMenu } from "./AccountMenu";

type RailItem = {
	to: "/" | "/about" | "/rules" | "/chat" | "/chat/gallery";
	label: string;
	icon: ReactNode;
};

/** The public pages, then the signed-in chat area (chat + gallery). */
const items: RailItem[] = [
	{ to: "/", label: "Home", icon: <HomeIcon /> },
	{ to: "/about", label: "About", icon: <InfoIcon /> },
	{ to: "/rules", label: "Rules", icon: <RulesIcon /> },
	{ to: "/chat", label: "Chat", icon: <ChatBubbleIcon /> },
	{ to: "/chat/gallery", label: "Gallery", icon: <ImageIcon /> },
];

/** Navigation rail of the chat area (tablet and desktop), same look as the agent inbox. */
export function ChatRail() {
	const site = useSite();
	const pathname = useRouterState({ select: (st) => st.location.pathname });
	const me = useQuery(meQuery);
	const { signOut, signingOut } = useSignOut();

	return (
		<nav aria-label="Main" className={railNavClass}>
			<Link
				to="/"
				aria-label={`${site.name} — home`}
				className="grid size-10 place-items-center overflow-hidden rounded-full ring-1 ring-accent/35 ring-offset-2 ring-offset-bg"
			>
				<BrandBadge className="size-full" />
			</Link>
			<ul className="mt-5 flex flex-col gap-1.5">
				{items.map((item) => (
					<li key={item.to}>
						<Link
							to={item.to}
							aria-current={pathname === item.to ? "page" : undefined}
							className={railItemClass(pathname === item.to)}
						>
							<RailItemBody icon={item.icon} label={item.label} />
						</Link>
					</li>
				))}
			</ul>
			{me.data && (
				<div className="mt-auto">
					<AccountMenu
						user={me.data}
						onSignOut={signOut}
						signingOut={signingOut}
					/>
				</div>
			)}
		</nav>
	);
}

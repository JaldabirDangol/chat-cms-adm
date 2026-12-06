import { conversationQuery, meQuery } from "@lqz/chat-core/chat/queries";
import { ChatBubbleIcon } from "@lqz/chat-ui/icons";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";

/**
 * Floating shortcut to the support chat on every page except /chat.
 * Client-only data: a signed-in customer sees an unread badge (fetched on
 * mount and window focus, never polled). Signed out, loading, or anything
 * unexpected → the plain launcher.
 */
export function ChatLauncher() {
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);
	const hidden = pathname === "/chat" || pathname.startsWith("/chat/");

	const me = useQuery({ ...meQuery, enabled: mounted && !hidden });
	const customer = me.data?.role === "customer" ? me.data : null;
	const conversation = useQuery({
		...conversationQuery(customer?.id ?? "anonymous"),
		enabled: mounted && !hidden && customer !== null,
		staleTime: 0,
		refetchOnWindowFocus: true,
	});

	if (hidden) return null;
	const unread = customer ? (conversation.data?.unreadCount ?? 0) : 0;
	const label =
		unread > 0
			? `Chat with support — ${unread} unread ${unread === 1 ? "message" : "messages"}`
			: "Chat with support";

	return (
		<Link
			to="/chat"
			aria-label={label}
			className="launcher-in group fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 inline-flex min-h-12 items-center gap-2.5 rounded-full border border-accent/40 bg-bg-2/95 py-2 pr-5 pl-2 text-sm text-ink shadow-[0_18px_40px_-12px_rgb(0_0_0/0.8),0_0_0_4px_rgb(245_194_58/0.06)] backdrop-blur-md transition-[border-color,box-shadow,transform] duration-200 hover:border-accent hover:shadow-[0_18px_40px_-12px_rgb(0_0_0/0.8),0_0_0_6px_rgb(245_194_58/0.12)] active:scale-[0.97] sm:right-6 sm:bottom-6"
		>
			<span className="relative grid size-9 place-items-center rounded-full bg-accent text-bg">
				<ChatBubbleIcon className="size-[18px]" />
				{unread > 0 && (
					<span
						key={unread}
						aria-hidden="true"
						className="badge-pop absolute -top-1.5 -right-1.5 grid min-w-5 place-items-center rounded-full border-2 border-bg-2 bg-error px-1 text-[0.625rem] leading-4 font-bold text-white tabular-nums"
					>
						{unread > 99 ? "99+" : unread}
					</span>
				)}
			</span>
			<span className="font-semibold">Chat</span>
			<span
				aria-hidden="true"
				className="hidden text-[0.8125rem] text-ink-2 sm:inline"
			>
				with support
			</span>
		</Link>
	);
}

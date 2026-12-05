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
			className="group fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 inline-flex min-h-12 items-center gap-2.5 rounded-full border border-line-strong bg-surface/95 py-2 pr-4 pl-3 text-sm text-ink shadow-2xl shadow-black/50 backdrop-blur-md transition-[border-color,transform] duration-200 hover:border-accent/60 active:scale-[0.97] sm:right-6 sm:bottom-6"
		>
			<span className="relative grid size-8 place-items-center rounded-full bg-accent text-bg">
				<ChatBubbleIcon className="size-[18px]" />
				{unread > 0 && (
					<span
						aria-hidden="true"
						className="absolute -top-1.5 -right-1.5 grid min-w-5 place-items-center rounded-full border-2 border-surface bg-error px-1 font-mono text-[0.625rem] leading-4 font-medium text-white"
					>
						{unread > 99 ? "99+" : unread}
					</span>
				)}
			</span>
			<span className="font-medium">Chat</span>
			<span
				aria-hidden="true"
				className="hidden font-mono text-[0.6875rem] tracking-[0.04em] text-ink-2 sm:inline"
			>
				with support
			</span>
		</Link>
	);
}

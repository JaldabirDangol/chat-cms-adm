import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Link,
	Scripts,
	useRouterState,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ChatLauncher } from "#/components/ChatLauncher";
import { SiteFooter } from "#/components/SiteFooter";
import { SiteHeader } from "#/components/SiteHeader";
import { site } from "#/content/site";
import appCss from "../styles.css?url";

export const Route = createRootRouteWithContext<{
	queryClient: QueryClient;
}>()({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1, viewport-fit=cover",
			},
			{ name: "theme-color", content: "#101114" },
			{ title: site.name },
			{ name: "description", content: site.description },
		],
		links: [
			{ rel: "stylesheet", href: appCss },
			{ rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
		],
	}),
	shellComponent: RootDocument,
	notFoundComponent: NotFound,
});

function RootDocument({ children }: { children: ReactNode }) {
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	// The chat has its own full-viewport layout (rail like the agent inbox):
	// no site header or footer there.
	const isChat = pathname === "/chat" || pathname.startsWith("/chat/");
	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body>
				<a
					href="#main"
					className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:text-bg"
				>
					Skip to content
				</a>
				{!isChat && <SiteHeader />}
				<main id="main">{children}</main>
				{!isChat && <SiteFooter />}
				<ChatLauncher />
				<Scripts />
			</body>
		</html>
	);
}

function NotFound() {
	return (
		<section className="mx-auto max-w-7xl px-5 py-28 sm:px-8">
			<p className="label">
				<span className="text-accent">[ 404 ]</span> Off the map
			</p>
			<h1 className="mt-6 font-display text-5xl font-semibold tracking-tight">
				This page isn’t in the zone.
			</h1>
			<Link
				to="/"
				className="mt-8 inline-flex min-h-11 items-center text-accent-2 hover:underline"
			>
				Back to home
			</Link>
		</section>
	);
}

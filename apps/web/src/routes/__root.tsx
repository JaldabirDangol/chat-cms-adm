import { BrandBadge } from "@lqz/chat-ui/BrandBadge";
import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Link,
	Scripts,
	useRouterState,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ChatAlerts } from "#/components/ChatAlerts";
import { ChatLauncher } from "#/components/ChatLauncher";
import { LiveWinsBanner } from "#/components/LiveWinsBanner";
import { PageMotion, usePageMotion } from "#/components/PageMotion";
import { SiteFooter } from "#/components/SiteFooter";
import { SiteHeader } from "#/components/SiteHeader";
import { SmoothScroll } from "#/components/SmoothScroll";
import { VisitTracker } from "#/components/VisitTracker";
import type { SiteResult } from "#/lib/cms/site";
import { getSiteContent } from "#/lib/cms/site.functions";
import appCss from "../styles.css?url";

export const Route = createRootRouteWithContext<{
	queryClient: QueryClient;
}>()({
	// All copy comes from Mino (docs/api/cms-v1.md), loaded on the server.
	loader: () => getSiteContent(),
	staleTime: 30_000,
	head: ({ loaderData }) => ({
		meta: [
			{ charSet: "utf-8" },
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1, viewport-fit=cover",
			},
			{ name: "theme-color", content: "#140e1d" },
			...(loaderData?.status === "ok"
				? [
						{ title: loaderData.site.name },
						{ name: "description", content: loaderData.site.description },
					]
				: []),
		],
		links: [
			{ rel: "stylesheet", href: appCss },
			{
				rel: "icon",
				href: "/brand/favicon-32.png",
				type: "image/png",
				sizes: "32x32",
			},
			{
				rel: "icon",
				href: "/brand/favicon-64.png",
				type: "image/png",
				sizes: "64x64",
			},
			{ rel: "apple-touch-icon", href: "/brand/apple-touch-icon.png" },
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
	const content = useRouterState({
		select: (s) =>
			s.matches.find((m) => m.routeId === "__root__")?.loaderData as
				| SiteResult
				| undefined,
	});
	if (content?.status !== "ok") {
		return (
			<html lang="en">
				<head>
					<HeadContent />
				</head>
				<body>
					<ContentUnavailable />
					<Scripts />
				</body>
			</html>
		);
	}
	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body>
				<a
					href="#main"
					className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-bg"
				>
					Skip to content
				</a>
				{!isChat && <LiveWinsBanner />}
				{!isChat && <SiteHeader />}
				<PageMotion>
					<main id="main">{children}</main>
					{!isChat && <SiteFooter />}
				</PageMotion>
				{!isChat && <SmoothScroll />}
				<ChatLauncher />
				<ChatAlerts />
				<VisitTracker />
				<Scripts />
			</body>
		</html>
	);
}

/** Mino could not be reached and this server has no earlier copy of the content. */
function ContentUnavailable() {
	return (
		<main
			id="main"
			className="velvet mx-auto flex min-h-dvh max-w-3xl flex-col justify-center px-5 py-28 sm:px-8"
		>
			<BrandBadge className="size-16" />
			<p className="label mt-8 text-accent">Temporarily unavailable</p>
			<h1 className="mt-4 font-display text-4xl font-extrabold tracking-[-0.03em] sm:text-5xl">
				The site could not be loaded right now.
			</h1>
			<p className="mt-6 text-lg leading-relaxed text-ink-2">
				Please try again in a minute.
			</p>
			<a
				href="/"
				className="mt-8 inline-flex min-h-12 w-fit items-center rounded-full bg-accent px-6 font-semibold text-bg transition-colors hover:bg-accent-hi"
			>
				Try again
			</a>
		</main>
	);
}

function NotFound() {
	usePageMotion();
	return (
		<section className="velvet overflow-hidden">
			<div className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32">
				<p
					aria-hidden="true"
					data-reveal="heading"
					className="font-display text-[clamp(5rem,18vw,11rem)] leading-none font-extrabold tracking-[-0.04em] text-queen"
				>
					404
				</p>
				<h1
					data-reveal="up"
					className="mt-4 font-display text-[clamp(2rem,5vw,3.25rem)] font-extrabold tracking-[-0.03em]"
				>
					This page isn’t in the zone.
				</h1>
				<Link
					to="/"
					className="mt-8 inline-flex min-h-12 items-center rounded-full border border-line-strong px-6 font-semibold transition-colors hover:border-accent hover:text-accent"
				>
					Back to home
				</Link>
			</div>
		</section>
	);
}

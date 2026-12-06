import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Link,
	Scripts,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { INBOX_TITLE } from "#/lib/inboxQueries";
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
			{ name: "theme-color", content: "#140e1d" },
			{ name: "robots", content: "noindex, nofollow" },
			{ title: INBOX_TITLE },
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
	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body>
				{children}
				<Scripts />
			</body>
		</html>
	);
}

function NotFound() {
	return (
		<main className="grid h-dvh place-items-center px-6">
			<div>
				<p className="label text-accent">404 · Not found</p>
				<h1 className="mt-4 font-display text-3xl font-semibold tracking-tight">
					This page isn’t part of the inbox.
				</h1>
				<Link
					to="/"
					search={{ view: "all" }}
					className="mt-6 inline-flex min-h-11 items-center text-accent-2 hover:underline"
				>
					Back to the inbox
				</Link>
			</div>
		</main>
	);
}

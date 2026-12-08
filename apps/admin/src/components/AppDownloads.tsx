import { DownloadIcon } from "@lqz/chat-ui/icons";
import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { type AppFile, formatSize } from "#/lib/appDownloads";
import { getAppDownloads } from "#/lib/appDownloads.functions";
import { inboxKeys } from "#/lib/inboxQueries";
import { useInbox } from "./InboxProvider";

/**
 * Download (rail; phones: account menu): the Android APKs uploaded in Mino → App downloads
 * (docs/api/cms-v1.md). Agents get both apps here on every site; the website shows the team
 * app only on a dev site.
 */
export function AppDownloads() {
	const { user } = useInbox();
	const headingId = useId();
	const apps = useQuery({
		queryKey: inboxKeys.appDownloads(user.id),
		queryFn: () => getAppDownloads(),
		staleTime: 30_000,
	});
	return (
		<div className="pane-scroll min-h-0 flex-1 overflow-y-auto">
			<div className="enter mx-auto w-full max-w-3xl px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
				<header className="border-b border-line pb-6">
					<p className="label">Android</p>
					<h1
						id={headingId}
						className="mt-2 font-display text-[clamp(1.75rem,3vw,2.25rem)] leading-tight font-bold tracking-tight"
					>
						Download
					</h1>
					<p className="mt-2 max-w-[60ch] text-sm text-ink-2">
						Open this page on the phone and tap Download APK. Android may ask
						you to allow installs from the browser. New versions are uploaded in
						Mino → App downloads.
					</p>
				</header>
				{apps.isPending ? (
					<div aria-busy="true" className="skeleton mt-8 h-40 rounded-xl" />
				) : apps.isError ? (
					<p role="alert" className="mt-8 text-sm text-ink-2">
						Couldn’t load the apps.{" "}
						<button
							type="button"
							onClick={() => void apps.refetch()}
							className="min-h-11 text-accent-2 hover:underline"
						>
							Retry
						</button>
					</p>
				) : (
					<ul
						aria-labelledby={headingId}
						className="mt-8 divide-y divide-line rounded-xl border border-line"
					>
						<AppRow
							name="Team app"
							text="For agents: inbox, replies, dashboard, gallery. Sign in with the team password."
							file={apps.data.team}
						/>
						<AppRow
							name="Customer app"
							text="What players install. Customers download it from the website’s Download page."
							file={apps.data.customer}
						/>
					</ul>
				)}
			</div>
		</div>
	);
}

function AppRow({
	name,
	text,
	file,
}: {
	name: string;
	text: string;
	file: AppFile | null;
}) {
	const facts = file
		? [
				file.version ? `Version ${file.version}` : null,
				file.size ? formatSize(file.size) : null,
			]
				.filter(Boolean)
				.join(" · ")
		: "";
	return (
		<li className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4 sm:p-5">
			<div className="min-w-0 flex-1">
				<p className="font-semibold">{name}</p>
				<p className="mt-0.5 text-sm text-ink-2">{text}</p>
				{facts ? (
					<p className="mt-1 font-mono text-xs text-ink-3">{facts}</p>
				) : null}
			</div>
			{file ? (
				<a
					href={file.url}
					rel="noopener"
					className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-bg transition-colors hover:bg-accent-hi"
				>
					<DownloadIcon />
					Download APK
				</a>
			) : (
				<p className="text-sm text-ink-3">Not uploaded yet</p>
			)}
		</li>
	);
}

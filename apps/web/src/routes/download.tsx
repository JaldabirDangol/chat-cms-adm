import { BrandBadge } from "@lqz/chat-ui/BrandBadge";
import { createFileRoute, Link } from "@tanstack/react-router";
import { usePageMotion } from "#/components/PageMotion";
import { EmptyState, SectionLabel } from "#/components/ui";
import { type AppFile, formatSize } from "#/lib/apps/format";
import {
	publicPageHead,
	siteFromMatches,
	useAppDownloads,
	useSite,
	useSiteOrigin,
} from "#/lib/cms/useSite";

/**
 * Download: the customer Android app (src/lib/apps/downloads.ts), uploaded in Mino → App
 * downloads. Never the team app: agents get that in the inbox.
 */
export const Route = createFileRoute("/download")({
	head: ({ matches }) => {
		const site = siteFromMatches(matches);
		return publicPageHead(matches, {
			name: "Download",
			path: "/download",
			description: site
				? `Download the ${site.name} app for Android: chat with support from your phone.`
				: null,
		});
	},
	component: DownloadPage,
});

/** The installed app's name (apps/mobile/app.json `expo.name`). */
const APP_NAME = "Lucy's Queen Zone";

const STEPS = [
	"Tap Download on your Android phone.",
	"Open the file. If Android asks, let your browser install apps, then tap Install.",
	"Open the app and sign in with the Google account you use here.",
] as const;

function DownloadPage() {
	const site = useSite();
	const { customer } = useAppDownloads();
	usePageMotion();
	return (
		<section className="velvet overflow-hidden border-b border-line">
			<div className="mx-auto grid max-w-7xl gap-14 px-5 pt-16 pb-20 sm:px-8 sm:pt-24 lg:grid-cols-[1fr_auto] lg:items-center lg:gap-20 lg:pb-28">
				<div className="min-w-0">
					<div data-reveal="label">
						<SectionLabel>Android app</SectionLabel>
					</div>
					<h1
						data-reveal="heading"
						className="mt-6 max-w-3xl font-display text-[clamp(2.5rem,6.5vw,4.75rem)] leading-[0.96] font-extrabold tracking-[-0.022em]"
					>
						Your chat with us, on your phone.
					</h1>
					<p
						data-reveal="up"
						className="mt-6 max-w-xl text-lg leading-relaxed text-ink-2 text-pretty"
					>
						The same support chat as this website, with a notification when we
						reply. It installs straight from here, not from Google Play.
					</p>

					{customer ? (
						<Install file={customer} />
					) : (
						<div data-reveal="up" className="mt-10 max-w-xl">
							<EmptyState
								title="The app isn’t ready to download yet"
								text="Until then, the chat on this website does everything the app will: sign in with Google and write to us."
							/>
						</div>
					)}

					<p data-reveal="up" className="mt-10 text-sm text-ink-3">
						On an iPhone? There’s no app yet.{" "}
						<Link to="/chat" className="text-accent-2 hover:underline">
							Use the chat on this website
						</Link>
						.
					</p>
				</div>

				<HomeScreen name={site.name} />
			</div>
		</section>
	);
}

function Install({ file }: { file: AppFile }) {
	const origin = useSiteOrigin();
	const facts = [
		file.version ? `Version ${file.version}` : null,
		file.size ? formatSize(file.size) : null,
		"Android",
	].filter(Boolean);
	return (
		<>
			<div
				data-reveal="up"
				className="mt-10 flex flex-wrap items-center gap-x-5 gap-y-3"
			>
				<a
					href={file.url}
					rel="noopener"
					data-shine
					className="btn-shine group inline-flex min-h-14 items-center gap-3 rounded-full bg-accent pr-2 pl-7 text-base font-semibold text-bg transition-[background-color,transform] duration-200 hover:bg-accent-hi active:scale-[0.97]"
				>
					Download the app
					<span className="grid size-10 place-items-center rounded-full bg-bg/15 transition-transform duration-300 group-hover:translate-y-0.5">
						<svg
							aria-hidden="true"
							viewBox="0 0 24 24"
							className="size-5"
							fill="none"
							stroke="currentColor"
							strokeWidth="2"
							strokeLinecap="round"
							strokeLinejoin="round"
						>
							<path d="M12 5v11m0 0-4.5-4.5M12 16l4.5-4.5M6 20h12" />
						</svg>
					</span>
				</a>
				<p className="text-sm text-ink-2 tabular-nums">{facts.join(" · ")}</p>
			</div>
			<p data-reveal="up" className="mt-4 hidden text-sm text-ink-3 lg:block">
				On a computer? Open{" "}
				<span className="text-ink-2">
					{origin
						? `${origin.replace(/^https?:\/\//, "")}/download`
						: "this page"}
				</span>{" "}
				on your Android phone.
			</p>

			<ol className="mt-12 max-w-xl border-t border-line">
				{STEPS.map((step, i) => (
					<li
						key={step}
						data-reveal-item
						className="flex items-baseline gap-4 border-b border-line py-4"
					>
						<span className="w-5 shrink-0 font-display text-lg font-bold text-accent tabular-nums">
							{i + 1}
						</span>
						<span className="leading-relaxed text-ink-2 text-pretty">
							{step}
						</span>
					</li>
				))}
			</ol>
			<p
				data-reveal="up"
				className="mt-4 max-w-xl text-sm leading-relaxed text-ink-3"
			>
				Android warns about apps from outside Google Play. This file comes
				straight from us; download it only from this page.
			</p>
		</>
	);
}

/**
 * The app on a phone: its push (title format from apps/api/internal/push: "name · N new
 * messages", no invented message text) above its home-screen icon. The badge is the app icon;
 * the label is the app's name in apps/mobile/app.json.
 */
function HomeScreen({ name }: { name: string }) {
	return (
		<div
			aria-hidden="true"
			data-parallax
			className="relative mx-auto hidden w-[17rem] lg:block"
		>
			<div className="relative aspect-[9/19] rounded-[2.75rem] border border-line-strong bg-bg-2 p-2.5 shadow-[0_40px_100px_-30px_rgb(0_0_0/0.9)]">
				<div className="relative flex h-full flex-col items-center overflow-hidden rounded-[2.2rem] bg-bg">
					<span className="mt-3 h-5 w-20 rounded-full bg-bg-2" />
					<div className="absolute inset-x-0 bottom-0 h-2/3 bg-[radial-gradient(closest-side,rgb(107_59_166/0.45),transparent)]" />

					<div className="relative mt-6 flex w-[88%] items-center gap-3 rounded-2xl border border-line bg-surface/90 p-3 shadow-[0_12px_30px_-12px_rgb(0_0_0/0.7)]">
						<BrandBadge className="size-9" />
						<div className="min-w-0 flex-1">
							<p className="flex items-center justify-between gap-2 text-[0.6875rem] text-ink-3">
								<span className="truncate">{APP_NAME}</span>
								<span>now</span>
							</p>
							<p className="mt-0.5 line-clamp-2 text-xs leading-snug font-semibold text-ink">
								{name} · 2 new messages
							</p>
						</div>
					</div>

					<div className="relative mt-auto mb-[30%] flex flex-col items-center">
						<span className="relative grid size-24 place-items-center">
							<span className="absolute -inset-3 animate-[spin_40s_linear_infinite] rounded-full border border-dashed border-accent/40" />
							<BrandBadge className="relative size-full shadow-[0_16px_40px_-12px_rgb(0_0_0/0.8)]" />
						</span>
						<span className="mt-5 text-center text-sm font-medium text-ink">
							{APP_NAME}
						</span>
					</div>
					<span className="absolute bottom-2.5 h-1 w-24 rounded-full bg-ink/25" />
				</div>
			</div>
		</div>
	);
}

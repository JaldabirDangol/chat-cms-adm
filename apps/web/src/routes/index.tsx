import { BrandBadge } from "@lqz/chat-ui/BrandBadge";
import { createFileRoute, Link } from "@tanstack/react-router";
import { type CSSProperties, useId, useRef } from "react";
import { usePageMotion } from "#/components/PageMotion";
import { ButtonLink, SectionLabel } from "#/components/ui";
import {
	originFromMatches,
	publicPageHead,
	siteFromMatches,
	useSite,
} from "#/lib/cms/useSite";
import { useReels } from "#/lib/motion/useReels";
import { siteJsonLd } from "#/lib/seo/seo";

export const Route = createFileRoute("/")({
	head: ({ matches }) => {
		const site = siteFromMatches(matches);
		const origin = originFromMatches(matches);
		return {
			...publicPageHead(matches, { name: null, path: "/" }),
			scripts:
				site && origin
					? [
							{
								type: "application/ld+json",
								children: siteJsonLd(origin, site.name, site.description),
							},
						]
					: [],
		};
	},
	component: Home,
});

function Home() {
	// Scroll reveals come from <PageMotion> in the root layout (attributes
	// below the hero only; the hero keeps its own CSS entrance). The step
	// reels are this page's own. Rules: docs/DESIGN_SYSTEM.md → Motion.
	const below = useRef<HTMLDivElement>(null);
	usePageMotion();
	useReels(below);
	return (
		<>
			<Hero />
			<div ref={below}>
				<Intro />
				<Offerings />
				<Updates />
				<ClosingBand />
			</div>
		</>
	);
}

function Hero() {
	const site = useSite();
	const { hero } = site.home;
	return (
		<section className="velvet relative overflow-hidden border-b border-line">
			<div className="mx-auto grid max-w-7xl items-center gap-10 px-5 pt-10 pb-16 sm:px-8 sm:pt-16 lg:grid-cols-12 lg:gap-8 lg:pt-20 lg:pb-24">
				<div className="enter lg:col-span-7">
					<SectionLabel>{hero.eyebrow}</SectionLabel>
					<h1 className="mt-6 font-display text-[clamp(2.75rem,8.5vw,5.75rem)] leading-[0.94] font-extrabold tracking-[-0.022em]">
						{hero.heading.map((line, i) => (
							<span
								key={line}
								className={`block ${i === hero.heading.length - 1 ? "text-accent" : ""}`}
							>
								{line}
							</span>
						))}
					</h1>
					<p className="mt-7 max-w-xl text-lg leading-relaxed text-ink-2 text-pretty">
						{hero.text}
					</p>
					<div className="mt-9 flex flex-wrap gap-3">
						<ButtonLink to="/chat">{hero.primaryCta}</ButtonLink>
						<ButtonLink to="/about" variant="ghost">
							{hero.secondaryCta}
						</ButtonLink>
					</div>
				</div>

				<HeroBadge />
			</div>
		</section>
	);
}

/**
 * The owner's badge on a stage: magenta spotlight, gold rings, a slow-turning
 * dashed rim like a coin edge. The badge carries the brand name, so it is the
 * hero's image (alt text) rather than decoration.
 */
function HeroBadge() {
	const { name } = useSite();
	return (
		<div className="order-first mx-auto w-[min(17rem,72vw)] sm:w-[22rem] lg:order-none lg:col-span-5 lg:w-full lg:max-w-[30rem] lg:justify-self-end">
			<div className="hero-badge relative aspect-square">
				<span
					aria-hidden="true"
					className="absolute -inset-[18%] rounded-full bg-[radial-gradient(closest-side,rgb(200_27_154/0.32),rgb(107_59_166/0.18)_55%,transparent)]"
				/>
				<span
					aria-hidden="true"
					className="absolute -inset-[7%] animate-[spin_60s_linear_infinite] rounded-full border-2 border-dashed border-accent/35"
				/>
				<span
					aria-hidden="true"
					className="absolute -inset-[2.5%] rounded-full border border-accent/50"
				/>
				<BrandBadge
					large
					priority
					alt={`${name} logo`}
					className="relative size-full shadow-[0_30px_80px_-20px_rgb(0_0_0/0.8)]"
				/>
			</div>
		</div>
	);
}

function Intro() {
	const { intro } = useSite().home;
	return (
		<section className="border-b border-line">
			<div className="mx-auto grid max-w-7xl gap-8 px-5 py-20 sm:px-8 md:grid-cols-12 lg:py-28">
				<div className="md:col-span-4">
					<div data-reveal="label">
						<SectionLabel>{intro.label}</SectionLabel>
					</div>
					<span
						aria-hidden="true"
						data-reveal="line"
						className="mt-5 block h-px w-24 bg-gradient-to-r from-accent/70 to-transparent"
					/>
				</div>
				<div className="md:col-span-8">
					<h2
						data-reveal="heading"
						className="font-display text-[clamp(1.9rem,4.5vw,3.25rem)] leading-[1.04] font-bold tracking-[-0.025em]"
					>
						{intro.heading}
					</h2>
					<div className="mt-8 grid gap-6 text-ink-2 sm:grid-cols-2">
						{intro.body.map((p, i) => (
							<p
								// biome-ignore lint/suspicious/noArrayIndexKey: text split from one CMS field; order is fixed
								key={i}
								data-reveal-item
								className="leading-relaxed text-pretty"
							>
								{p}
							</p>
						))}
					</div>
				</div>
			</div>
		</section>
	);
}

/** The real sequence on the site: each step number sits in a slot-machine reel window. */
function Offerings() {
	const { steps } = useSite().home;
	return (
		<section data-spotlight className="spotlight border-b border-line bg-bg-2">
			<div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
				<div className="max-w-3xl">
					<p data-reveal="label" className="label text-ink-2">
						{steps.label}
					</p>
					<h2
						data-reveal="heading"
						className="mt-4 font-display text-[clamp(1.9rem,4.5vw,3.25rem)] leading-[1.04] font-bold tracking-[-0.025em]"
					>
						{steps.heading}
					</h2>
				</div>

				<ol
					className="mt-14 grid gap-x-8 gap-y-12 md:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] lg:grid-cols-[repeat(var(--steps),minmax(0,1fr))]"
					style={{ "--steps": steps.items.length } as CSSProperties}
				>
					{steps.items.map((o, i) => (
						<li
							key={o.id}
							data-reveal-item
							data-reel
							className="group relative flex gap-5 md:flex-col"
						>
							<Reel n={i + 1} />
							{i < steps.items.length - 1 && <ReelLink dip={i % 2 === 0} />}
							<div>
								<h3 className="font-display text-2xl font-bold tracking-[-0.015em] sm:text-[1.75rem]">
									{o.title}
								</h3>
								<p className="mt-3 max-w-sm leading-relaxed text-ink-2 text-pretty">
									{o.summary}
								</p>
							</div>
						</li>
					))}
				</ol>
			</div>
		</section>
	);
}

/**
 * Curve from one reel to the next, alternating U and ∩ so the row reads as a
 * wave. Only on lg, where all steps sit on one row; it spans the rest of the
 * column plus the 2rem gap (gap-x-8) up to the next reel.
 */
function ReelLink({ dip }: { dip: boolean }) {
	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 100 40"
			preserveAspectRatio="none"
			className="pointer-events-none absolute top-0 left-[calc(3.5rem+0.75rem)] hidden h-[4.5rem] w-[calc(100%-3.5rem+2rem-1.5rem)] overflow-visible text-accent/60 lg:block"
		>
			<path
				d={dip ? "M0 20 Q50 60 100 20" : "M0 10 Q50 -30 100 10"}
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeDasharray="2 7"
				vectorEffect="non-scaling-stroke"
			/>
		</svg>
	);
}

/** A single slot reel: cream drum, magenta numeral, gold housing. */
function Reel({ n }: { n: number }) {
	return (
		<span
			aria-hidden="true"
			className="relative grid h-[4.5rem] w-14 shrink-0 place-items-center overflow-hidden rounded-xl border-2 border-accent/70 bg-[linear-gradient(180deg,#b9ad9c,#f4ecdf_28%,#f4ecdf_72%,#b9ad9c)] shadow-[inset_0_0_0_3px_rgb(20_14_29/0.85),0_10px_24px_-12px_rgb(0_0_0/0.9)] transition-transform duration-500 ease-[var(--ease-out-expo)] group-hover:-translate-y-1"
		>
			<span
				data-reel-num
				className="reel-num font-display text-[2.25rem] leading-none font-extrabold text-queen"
			>
				{n}
			</span>
		</span>
	);
}

function Updates() {
	const { updates } = useSite().home;
	return (
		<section className="border-b border-line">
			<div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-24">
				<header className="max-w-2xl">
					<p data-reveal="label" className="label">
						{updates.label}
					</p>
					<h2
						data-reveal="heading"
						className="mt-4 font-display text-[clamp(1.875rem,4vw,2.75rem)] leading-[1.05] font-bold tracking-[-0.025em]"
					>
						{updates.heading}
					</h2>
				</header>
				<div className="mt-10">
					{updates.items.length === 0 ? (
						<div data-reveal="up">
							<EmptyUpdates
								title={updates.emptyTitle}
								text={updates.emptyText}
							/>
						</div>
					) : (
						<UpdatesList items={updates.items} />
					)}
				</div>
			</div>
		</section>
	);
}

type UpdateItem = {
	id: number;
	title: string;
	summary: string;
	date: string;
	link?: string | null;
};

function UpdateTitle({ u }: { u: UpdateItem }) {
	if (!u.link) return <>{u.title}</>;
	return (
		<a
			href={u.link}
			target="_blank"
			rel="noopener noreferrer nofollow"
			className="underline decoration-accent-2/0 underline-offset-4 transition-colors hover:text-accent-2 hover:decoration-accent-2"
		>
			{u.title}
		</a>
	);
}

/**
 * Newest update large on the left with a gold-lit panel, the earlier ones on a timeline on
 * the right. With a single update only the large panel shows.
 */
function UpdatesList({ items }: { items: UpdateItem[] }) {
	const [latest, ...earlier] = items;
	if (!latest) return null;
	return (
		<div
			className={
				earlier.length
					? "grid gap-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-8"
					: ""
			}
		>
			<article
				data-reveal-item
				className="frame velvet relative flex flex-col justify-between gap-10 overflow-hidden rounded-xl p-7 sm:p-10"
			>
				<span
					aria-hidden="true"
					className="pointer-events-none absolute -top-16 -right-16 size-64 rounded-full bg-accent/10 blur-3xl"
				/>
				<span
					aria-hidden="true"
					className="grid size-12 place-items-center rounded-full bg-accent/10 text-accent ring-1 ring-accent/30"
				>
					<svg
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.6"
						strokeLinecap="round"
						strokeLinejoin="round"
						className="size-5"
					>
						<path d="M3 10v4h3l5 4V6L6 10H3Z" />
						<path d="M15 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />
					</svg>
				</span>
				<div>
					<p className="label text-accent">
						Newest · <time dateTime={latest.date}>{formatDate(latest.date)}</time>
					</p>
					<h3 className="mt-3 font-display text-[clamp(1.5rem,3vw,2.125rem)] leading-tight font-bold tracking-[-0.02em]">
						<UpdateTitle u={latest} />
					</h3>
					<p className="mt-3 max-w-xl whitespace-pre-line text-lg text-ink-2">
						{latest.summary}
					</p>
				</div>
			</article>
			{earlier.length > 0 && (
				<ol className="relative flex flex-col gap-4 border-l border-line pl-6 sm:pl-8">
					{earlier.map((u) => (
						<li
							key={u.id}
							data-reveal-item
							className="frame velvet relative rounded-lg p-6 transition-colors hover:border-accent-2/50"
						>
							<span
								aria-hidden="true"
								className="absolute top-8 -left-[1.9rem] size-3 rounded-full bg-accent ring-4 ring-bg sm:-left-[2.4rem]"
							/>
							<time className="label text-accent" dateTime={u.date}>
								{formatDate(u.date)}
							</time>
							<h3 className="mt-2 font-display text-lg leading-snug font-bold tracking-[-0.01em]">
								<UpdateTitle u={u} />
							</h3>
							<p className="mt-2 whitespace-pre-line text-ink-2">{u.summary}</p>
						</li>
					))}
				</ol>
			)}
		</div>
	);
}

/**
 * Nothing published yet: the message on the left, and on the right a faded preview of
 * where the first updates will appear. The preview is decoration (empty outlines, no text).
 */
function EmptyUpdates({ title, text }: { title: string; text: string }) {
	return (
		<div className="frame velvet grid overflow-hidden rounded-xl md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
			<div className="flex flex-col justify-center gap-4 p-7 sm:p-10">
				<span
					aria-hidden="true"
					className="grid size-12 place-items-center rounded-full bg-accent/10 text-accent ring-1 ring-accent/30"
				>
					<svg
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.6"
						strokeLinecap="round"
						strokeLinejoin="round"
						className="size-6"
					>
						<path d="M4 9v6h3l6 4V5L7 9H4z" />
						<path d="M17 9.5a4 4 0 0 1 0 5M19.5 7a7.5 7.5 0 0 1 0 10" />
					</svg>
				</span>
				<p className="font-display text-2xl leading-tight font-bold tracking-[-0.015em] text-balance sm:text-[1.75rem]">
					{title}
				</p>
				<p className="max-w-[38ch] leading-relaxed text-ink-2">{text}</p>
			</div>
			<div
				aria-hidden="true"
				className="relative hidden border-l border-line bg-bg/40 p-8 md:block"
				style={{
					maskImage: "linear-gradient(to bottom, #000 35%, transparent 100%)",
					WebkitMaskImage:
						"linear-gradient(to bottom, #000 35%, transparent 100%)",
				}}
			>
				<div className="space-y-4">
					{[1, 0.7, 0.45].map((o) => (
						<div
							key={o}
							style={{ opacity: o }}
							className="rounded-lg border border-dashed border-line-strong p-5"
						>
							<div className="h-2.5 w-16 rounded-full bg-accent/40" />
							<div className="mt-4 h-3.5 w-3/4 rounded-full bg-ink/15" />
							<div className="mt-3 h-2.5 w-full rounded-full bg-ink/10" />
							<div className="mt-2 h-2.5 w-2/3 rounded-full bg-ink/10" />
						</div>
					))}
				</div>
			</div>
		</div>
	);
}

// Dates are calendar days (YYYY-MM-DD); format in UTC so server and browser agree.
const dateFormat = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
	timeZone: "UTC",
});
function formatDate(day: string): string {
	const d = new Date(`${day}T00:00:00Z`);
	return Number.isNaN(d.getTime()) ? day : dateFormat.format(d);
}

function ClosingBand() {
	const { closing } = useSite().home;
	const headingId = useId();
	return (
		<section aria-labelledby={headingId}>
			<div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-24">
				<div
					data-reveal="up"
					data-shine
					data-spotlight
					className="closing-panel spotlight relative overflow-hidden rounded-2xl border border-line-strong"
				>
					<span
						aria-hidden="true"
						data-reveal="line"
						className="absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgb(245_194_58/0.55)_30%,rgb(245_194_58/0.55)_70%,transparent)]"
					/>
					<div className="grid items-center gap-10 px-6 py-10 sm:px-10 sm:py-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16 lg:px-16 lg:py-16">
						<div>
							<p
								data-reveal="label"
								className="flex items-center gap-3 text-xs font-semibold tracking-[0.2em] text-accent uppercase"
							>
								<span aria-hidden="true" className="h-px w-7 bg-accent/60" />
								{closing.label}
							</p>
							<h2
								id={headingId}
								data-reveal="heading"
								className="mt-5 font-display text-[clamp(2.25rem,5vw,3.5rem)] leading-[1.02] font-extrabold tracking-[-0.03em] text-balance"
							>
								{closing.heading}
							</h2>
							{closing.text && (
								<p className="mt-4 max-w-[34ch] text-lg leading-relaxed text-ink-2 text-pretty">
									{closing.text}
								</p>
							)}
							<div data-magnetic="0.2" className="mt-8 inline-block">
								<Link
									to="/chat"
									className="btn-shine group flex min-h-14 items-center justify-between gap-6 rounded-full bg-accent py-2 pr-2 pl-7 text-base font-semibold tracking-[-0.01em] text-bg shadow-[0_18px_40px_-18px_rgb(245_194_58/0.65),inset_0_1px_0_rgb(255_255_255/0.35),inset_0_-2px_0_rgb(0_0_0/0.16)] transition-[background-color,box-shadow,transform] duration-300 ease-[var(--ease-out-quart)] hover:bg-accent-hi hover:shadow-[0_22px_48px_-16px_rgb(245_194_58/0.8),inset_0_1px_0_rgb(255_255_255/0.4),inset_0_-2px_0_rgb(0_0_0/0.16)] active:scale-[0.98]"
								>
									{closing.cta}
									<span
										aria-hidden="true"
										className="grid size-10 place-items-center overflow-hidden rounded-full bg-bg text-accent transition-colors duration-300 group-hover:bg-[#241933]"
									>
										<ArrowIcon />
									</span>
								</Link>
							</div>
						</div>
						<ChatSketch />
					</div>
				</div>
			</div>
		</section>
	);
}

/** A wordless sketch of a conversation: the team's bubble, then the player's. Decoration only. */
function ChatSketch() {
	return (
		<div
			aria-hidden="true"
			className="mx-auto hidden w-full max-w-sm space-y-4 sm:block lg:max-w-none"
		>
			<div className="flex items-end gap-3">
				<BrandBadge className="size-10 shrink-0 ring-1 ring-accent/40" />
				<div className="w-[78%] rounded-2xl rounded-bl-sm border border-line-strong bg-surface/80 p-4 shadow-lg shadow-black/20">
					<div className="h-2.5 w-11/12 rounded-full bg-ink/20" />
					<div className="mt-2.5 h-2.5 w-3/4 rounded-full bg-ink/15" />
					<div className="mt-2.5 h-2.5 w-1/2 rounded-full bg-ink/10" />
				</div>
			</div>
			<div className="flex justify-end">
				<div className="w-[62%] rounded-2xl rounded-br-sm bg-queen/25 p-4 ring-1 ring-queen/40">
					<div className="h-2.5 w-4/5 rounded-full bg-ink/25" />
					<div className="mt-2.5 h-2.5 w-3/5 rounded-full bg-ink/20" />
				</div>
			</div>
			<div className="flex items-end gap-3">
				<BrandBadge className="size-10 shrink-0 opacity-0" />
				<div className="flex gap-1.5 rounded-2xl rounded-bl-sm border border-line-strong bg-surface/60 px-4 py-3.5">
					<span className="size-2 rounded-full bg-accent/70" />
					<span className="size-2 rounded-full bg-accent/45" />
					<span className="size-2 rounded-full bg-accent/25" />
				</div>
			</div>
		</div>
	);
}

/** Arrow that slides out right and back in from the left on hover. */
function ArrowIcon() {
	return (
		<span className="relative block size-4">
			{[
				"transition-transform duration-300 ease-[var(--ease-out-quart)] group-hover:translate-x-7",
				"-translate-x-7 transition-transform duration-300 ease-[var(--ease-out-quart)] group-hover:translate-x-0",
			].map((cls) => (
				<svg
					key={cls}
					aria-hidden="true"
					viewBox="0 0 16 16"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.75"
					strokeLinecap="round"
					strokeLinejoin="round"
					className={`absolute inset-0 size-4 ${cls}`}
				>
					<path d="M3 8h10M9 4l4 4-4 4" />
				</svg>
			))}
		</span>
	);
}

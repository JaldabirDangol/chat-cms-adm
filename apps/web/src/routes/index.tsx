import { BrandBadge } from "@lqz/chat-ui/BrandBadge";
import { createFileRoute } from "@tanstack/react-router";
import { type CSSProperties, useRef } from "react";
import { usePageMotion } from "#/components/PageMotion";
import { ButtonLink, EmptyState, SectionLabel } from "#/components/ui";
import { useSite } from "#/lib/cms/useSite";
import { useReels } from "#/lib/motion/useReels";

export const Route = createFileRoute("/")({ component: Home });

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
			<div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 md:grid-cols-12 lg:py-28">
				<div className="md:col-span-4">
					<p data-reveal="label" className="label">
						{updates.label}
					</p>
					<h2
						data-reveal="heading"
						className="mt-4 font-display text-3xl font-bold tracking-[-0.02em]"
					>
						{updates.heading}
					</h2>
				</div>
				<div className="md:col-span-8">
					{updates.items.length === 0 ? (
						<div data-reveal="up">
							<EmptyState title={updates.emptyTitle} text={updates.emptyText} />
						</div>
					) : (
						<ul>
							<li
								aria-hidden="true"
								data-reveal="line"
								className="h-px bg-line"
							/>
							{updates.items.map((u) => (
								<li
									key={u.id}
									data-reveal-item
									className="border-b border-line py-7"
								>
									<time className="label text-accent" dateTime={u.date}>
										{formatDate(u.date)}
									</time>
									<h3 className="mt-2 font-display text-xl font-bold tracking-[-0.01em]">
										{u.link ? (
											<a
												href={u.link}
												target="_blank"
												rel="noopener noreferrer nofollow"
												className="underline decoration-accent-2/0 underline-offset-4 transition-colors hover:text-accent-2 hover:decoration-accent-2"
											>
												{u.title}
											</a>
										) : (
											u.title
										)}
									</h3>
									<p className="mt-2 whitespace-pre-line text-ink-2">
										{u.summary}
									</p>
								</li>
							))}
						</ul>
					)}
				</div>
			</div>
		</section>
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
	return (
		<section>
			<div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
				<div data-parallax="18">
					<div data-reveal="wipe" data-lights data-shine className="marquee">
						<div
							data-spotlight
							className="velvet spotlight relative z-10 flex flex-col gap-8 overflow-hidden rounded-[1.1rem] border border-accent/30 bg-bg-2 p-8 sm:p-12 md:flex-row md:items-end md:justify-between"
						>
							<div>
								<p data-reveal="label" className="label text-accent">
									{closing.label}
								</p>
								<p
									data-reveal="heading"
									className="mt-4 max-w-xl font-display text-[clamp(1.75rem,4vw,2.75rem)] leading-[1.04] font-bold tracking-[-0.025em] text-balance"
								>
									{closing.heading}
									{closing.text && (
										<>
											{" "}
											<span className="text-ink-2">{closing.text}</span>
										</>
									)}
								</p>
							</div>
							<div data-magnetic className="shrink-0">
								<ButtonLink to="/chat">{closing.cta}</ButtonLink>
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>
	);
}

import { createFileRoute } from "@tanstack/react-router";
import { LogoMark } from "#/components/Logo";
import { pad } from "#/components/nav";
import { ButtonLink, EmptyState, SectionLabel } from "#/components/ui";
import { useSite } from "#/lib/cms/useSite";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
	return (
		<>
			<Hero />
			<Intro />
			<Offerings />
			<Updates />
			<ClosingBand />
		</>
	);
}

function Hero() {
	const site = useSite();
	const { hero } = site.home;
	return (
		<section className="relative overflow-hidden border-b border-line">
			<div className="mx-auto grid max-w-7xl gap-12 px-5 pt-14 pb-16 sm:px-8 sm:pt-20 lg:grid-cols-12 lg:gap-8 lg:pt-28 lg:pb-24">
				<div className="enter lg:col-span-7">
					<p className="label flex items-center gap-3">
						<span
							className="inline-block size-1.5 bg-accent"
							aria-hidden="true"
						/>
						{site.shortName} — {hero.eyebrow}
					</p>
					<h1 className="mt-7 font-display text-[clamp(2.6rem,8.5vw,5.25rem)] leading-[0.9] font-semibold tracking-[-0.045em]">
						{hero.heading.map((line, i) => (
							<span
								key={line}
								className={`block ${i === hero.heading.length - 1 ? "text-ink-2" : ""}`}
							>
								{line}
							</span>
						))}
					</h1>
					<p className="mt-8 max-w-xl text-lg leading-relaxed text-ink-2 text-pretty">
						{hero.text}
					</p>
					<div className="mt-10 flex flex-wrap gap-3">
						<ButtonLink to="/chat">{hero.primaryCta}</ButtonLink>
						<ButtonLink to="/about" variant="ghost">
							{hero.secondaryCta}
						</ButtonLink>
					</div>
				</div>

				<HeroEmblem />
			</div>
		</section>
	);
}

/** Decorative brand emblem: crown in a HUD frame. Carries no information. */
function HeroEmblem() {
	const { shortName } = useSite();
	return (
		<div
			aria-hidden="true"
			className="enter relative hidden [animation-delay:120ms] sm:block lg:col-span-5 lg:self-end"
		>
			<div className="ticks dot-grid relative aspect-square w-full max-w-md lg:ml-auto">
				<div className="absolute inset-[18%] grid place-items-center rounded-full border border-line">
					<div className="absolute inset-[14%] rounded-full border border-dashed border-line" />
					<LogoMark className="relative size-[42%] text-accent drop-shadow-[0_0_24px_rgb(215_255_69/0.25)]" />
				</div>
				<span className="label absolute top-4 left-4">{shortName}</span>
				<span className="label absolute top-4 right-4">Zone</span>
				<span className="label absolute bottom-4 left-4">N°01</span>
				<span className="absolute right-4 bottom-4 h-px w-16 bg-accent" />
				<span className="absolute top-1/2 left-0 h-px w-[10%] bg-line-strong" />
				<span className="absolute top-1/2 right-0 h-px w-[10%] bg-line-strong" />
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
					<SectionLabel index="01">{intro.label}</SectionLabel>
				</div>
				<div className="md:col-span-8">
					<h2 className="font-display text-[clamp(1.9rem,4.5vw,3.25rem)] leading-[1.05] font-medium tracking-[-0.025em] text-balance">
						{intro.heading}
					</h2>
					<div className="mt-8 grid gap-6 text-ink-2 sm:grid-cols-2">
						{intro.body.map((p, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: text split from one CMS field; order is fixed
							<p key={i} className="leading-relaxed">
								{p}
							</p>
						))}
					</div>
				</div>
			</div>
		</section>
	);
}

function Offerings() {
	const { steps } = useSite().home;
	return (
		<section className="border-b border-line bg-bg-2">
			<div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
				<div className="flex flex-wrap items-end justify-between gap-6">
					<div>
						<SectionLabel index="02">{steps.label}</SectionLabel>
						<h2 className="mt-5 font-display text-[clamp(1.9rem,4.5vw,3.25rem)] leading-[1.05] font-medium tracking-[-0.025em]">
							{steps.heading}
						</h2>
					</div>
				</div>

				<ol className="mt-12 border-t border-line">
					{steps.items.map((o, i) => (
						<li
							key={o.id}
							className="group relative grid grid-cols-[3rem_1fr] gap-x-4 gap-y-2 border-b border-line py-7 sm:grid-cols-[4rem_1fr_1.4fr] sm:items-baseline sm:gap-x-8 sm:py-9"
						>
							<span className="absolute inset-y-0 left-0 w-px origin-top scale-y-0 bg-accent transition-transform duration-300 group-hover:scale-y-100" />
							<span className="font-mono text-sm text-ink-2 transition-colors group-hover:text-accent">
								{pad(i + 1)}
							</span>
							<h3 className="font-display text-2xl font-medium tracking-tight sm:text-3xl">
								{o.title}
							</h3>
							<p className="col-start-2 leading-relaxed text-ink-2 sm:col-start-3">
								{o.summary}
							</p>
						</li>
					))}
				</ol>
			</div>
		</section>
	);
}

function Updates() {
	const { updates } = useSite().home;
	return (
		<section className="border-b border-line">
			<div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 md:grid-cols-12 lg:py-28">
				<div className="md:col-span-4">
					<SectionLabel index="03">{updates.label}</SectionLabel>
					<h2 className="mt-5 font-display text-3xl font-medium tracking-tight">
						{updates.heading}
					</h2>
				</div>
				<div className="md:col-span-8">
					{updates.items.length === 0 ? (
						<EmptyState title={updates.emptyTitle} text={updates.emptyText} />
					) : (
						<ul className="border-t border-line">
							{updates.items.map((u) => (
								<li key={u.id} className="border-b border-line py-6">
									<time className="label" dateTime={u.date}>
										{formatDate(u.date)}
									</time>
									<h3 className="mt-2 font-display text-xl font-medium">
										{u.link ? (
											<a
												href={u.link}
												target="_blank"
												rel="noopener noreferrer nofollow"
												className="hover:text-accent"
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
				<div className="ticks flex flex-col gap-8 p-8 sm:p-12 md:flex-row md:items-end md:justify-between">
					<div>
						<p className="label">{closing.label}</p>
						<p className="mt-4 max-w-xl font-display text-[clamp(1.75rem,4vw,2.75rem)] leading-[1.05] font-medium tracking-[-0.02em]">
							{closing.heading}
							{closing.text && (
								<>
									{" "}
									<span className="text-ink-2">{closing.text}</span>
								</>
							)}
						</p>
					</div>
					<ButtonLink to="/chat">{closing.cta}</ButtonLink>
				</div>
			</div>
		</section>
	);
}

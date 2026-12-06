import { createFileRoute, Link } from "@tanstack/react-router";
import type { CSSProperties, ReactNode } from "react";
import { z } from "zod";
import { pad } from "#/components/nav";
import { ButtonLink, EmptyState, PageHeader } from "#/components/ui";
import type { Game, GamesResult } from "#/lib/cms/games";
import type { Rule, RulesResult } from "#/lib/cms/rules";
import { getRulesAndGames } from "#/lib/cms/rules.functions";
import { pageTitle, siteFromMatches, useSite } from "#/lib/cms/useSite";

const searchSchema = z.object({
	/** 1-based position of the open rule; the first one when missing or invalid. */
	rule: z.coerce.number().int().min(1).optional().catch(undefined),
});

export const Route = createFileRoute("/rules")({
	validateSearch: searchSchema,
	head: ({ matches }) => {
		const lead = siteFromMatches(matches)?.rules.lead;
		return {
			meta: [
				{ title: pageTitle("Rules & Games", matches) },
				...(lead ? [{ name: "description", content: lead }] : []),
			],
		};
	},
	loader: () => getRulesAndGames(),
	// Changes rarely; refetch at most every minute while browsing.
	staleTime: 60_000,
	component: RulesAndGames,
});

const dateFormat = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "long",
	year: "numeric",
	timeZone: "Asia/Kathmandu",
});

/** One page, two sections: the games (circles), then the rules browser. */
function RulesAndGames() {
	const { rules, games } = Route.useLoaderData();
	const { rules: copy } = useSite();

	return (
		<>
			<PageHeader
				index="03"
				label={`${copy.rulesTab} & ${copy.gamesTab}`}
				heading={copy.heading}
				lead={copy.lead}
			/>

			<nav aria-label="On this page" className="border-b border-line">
				<ul className="mx-auto grid max-w-7xl sm:grid-cols-2">
					<JumpLink
						href="#games"
						index="A"
						label={copy.gamesLabel}
						count={games.status === "ok" ? games.games.length : null}
					/>
					<JumpLink
						href="#rules"
						index="B"
						label={copy.listLabel}
						count={rules.status === "ok" ? rules.rules.length : null}
					/>
				</ul>
			</nav>

			<section
				id="games"
				aria-labelledby="games-title"
				className="scroll-mt-20 border-b border-line bg-bg-2"
			>
				<div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-24">
					<SectionTitle id="games-title" index="A">
						{copy.gamesLabel}
					</SectionTitle>
					<div className="mt-12 sm:mt-16">
						<GamesPanel result={games} />
					</div>
				</div>
			</section>

			<section
				id="rules"
				aria-labelledby="rules-title"
				className="scroll-mt-20 border-b border-line"
			>
				<div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-24">
					<SectionTitle id="rules-title" index="B">
						{copy.listLabel}
					</SectionTitle>
					<div className="mt-12 sm:mt-16">
						<RulesPanel result={rules} />
					</div>
				</div>
			</section>

			<section>
				<div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-5 py-16 sm:px-8">
					<p className="font-display text-2xl font-medium tracking-tight">
						{copy.closingHeading}
					</p>
					<ButtonLink to="/chat">{copy.closingCta}</ButtonLink>
				</div>
			</section>
		</>
	);
}

/** Index row under the heading: jumps to a section further down. */
function JumpLink({
	href,
	index,
	label,
	count,
}: {
	href: string;
	index: string;
	label: string;
	count: number | null;
}) {
	return (
		<li className="border-line not-last:border-b sm:not-last:border-r sm:not-last:border-b-0">
			<a
				href={href}
				className="group flex min-h-20 items-center gap-5 px-5 py-6 transition-colors hover:bg-bg-2 sm:px-8"
			>
				<span className="font-mono text-xs text-accent">[ {index} ]</span>
				<span className="font-display text-xl font-medium tracking-tight">
					{label}
				</span>
				{count !== null && (
					<span className="font-mono text-sm text-ink-2">{pad(count)}</span>
				)}
				<span
					aria-hidden="true"
					className="ml-auto grid size-9 place-items-center rounded-full border border-line text-ink-2 transition-all duration-300 group-hover:translate-y-1 group-hover:border-accent group-hover:text-accent"
				>
					↓
				</span>
			</a>
		</li>
	);
}

function SectionTitle({
	id,
	index,
	children,
}: {
	id: string;
	index: string;
	children: ReactNode;
}) {
	return (
		<div>
			<p className="font-mono text-xs tracking-[0.2em] text-accent">
				[ {index} ]
			</p>
			<h2
				id={id}
				className="mt-4 font-display text-[clamp(2rem,5vw,3.5rem)] leading-none font-semibold tracking-[-0.03em]"
			>
				{children}
			</h2>
		</div>
	);
}

function RulesPanel({ result }: { result: RulesResult }) {
	const { rules: copy } = useSite();
	if (result.status === "unavailable") {
		return (
			<p className="rounded-md border border-line p-6 text-ink-2 sm:p-8">
				The rules could not be loaded right now. Try again in a moment, or ask
				us in the chat.
			</p>
		);
	}
	if (result.rules.length === 0) {
		return (
			<div className="rounded-md border border-line">
				<EmptyState title={copy.rulesTab} text={copy.empty} />
			</div>
		);
	}
	return (
		<RuleBrowser
			rules={result.rules}
			label={copy.listLabel}
			updatedAt={result.updatedAt}
		/>
	);
}

function GamesPanel({ result }: { result: GamesResult }) {
	const { rules: copy } = useSite();
	if (result.status === "unavailable") {
		return (
			<p className="rounded-md border border-line p-6 text-ink-2 sm:p-8">
				The games could not be loaded right now. Try again in a moment, or ask
				us in the chat.
			</p>
		);
	}
	if (result.games.length === 0) {
		return (
			<div className="rounded-md border border-line">
				<EmptyState title={copy.gamesTab} text={copy.gamesEmpty} />
			</div>
		);
	}
	return (
		<ul className="grid grid-cols-3 gap-x-4 gap-y-10 sm:grid-cols-4 sm:gap-x-6 sm:gap-y-14 lg:grid-cols-5">
			{result.games.map((game, i) => (
				<GameCircle key={game.id} game={game} index={i} />
			))}
		</ul>
	);
}

/**
 * Round cover in a dashed HUD ring, number badge on the rim, name below. Circles pop in
 * one after another; on hover the ring turns lime and slowly spins, the cover zooms.
 */
function GameCircle({ game, index }: { game: Game; index: number }) {
	return (
		<li
			className="game-in"
			style={{ "--i": Math.min(index, 14) } as CSSProperties}
		>
			<figure className="group flex flex-col items-center text-center">
				<div className="relative aspect-square w-full max-w-44">
					<span
						aria-hidden="true"
						className="absolute -inset-1.5 rounded-full border border-dashed border-line-strong transition-colors duration-300 group-hover:animate-[spin_14s_linear_infinite] group-hover:border-accent/70 sm:-inset-2"
					/>
					<div className="relative size-full overflow-hidden rounded-full border border-line bg-bg shadow-[0_10px_30px_-12px_rgb(0_0_0/0.8)] transition-shadow duration-500 group-hover:shadow-[0_0_44px_-6px_rgb(215_255_69/0.35)]">
						<img
							src={game.image.url}
							alt={game.image.alt}
							width={game.image.width ?? undefined}
							height={game.image.height ?? undefined}
							loading={index < 10 ? "eager" : "lazy"}
							decoding="async"
							className="size-full object-cover transition-transform duration-700 ease-[var(--ease-out-quart)] group-hover:scale-110"
						/>
					</div>
					<span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-line bg-bg px-2 py-0.5 font-mono text-[0.65rem] text-accent transition-colors group-hover:border-accent/60">
						{pad(index + 1)}
					</span>
				</div>
				<figcaption className="mt-5 sm:mt-6">
					<span className="block font-display text-sm leading-tight font-medium tracking-tight text-balance transition-colors group-hover:text-accent sm:text-lg">
						{game.name}
					</span>
					{game.summary && (
						<span className="mt-1 block text-xs leading-snug text-ink-2">
							{game.summary}
						</span>
					)}
				</figcaption>
			</figure>
		</li>
	);
}

/**
 * Titles on the left, the chosen rule on the right (titles scroll sideways above it on
 * phones). The choice lives in the URL (?rule=2) so it can be shared; the first rule
 * is open by default.
 */
function RuleBrowser({
	rules,
	label,
	updatedAt,
}: {
	rules: Rule[];
	label: string;
	updatedAt: string | null;
}) {
	const { rule: wanted } = Route.useSearch();
	const index = wanted && wanted <= rules.length ? wanted - 1 : 0;
	const rule = rules[index] ?? rules[0];
	if (!rule) return null;
	const panelId = "rule-panel";

	return (
		<div className="grid gap-8 md:grid-cols-12 md:gap-10">
			<nav aria-label={label} className="min-w-0 md:col-span-4">
				<div className="md:sticky md:top-28">
					<ol className="-mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 pb-2 sm:-mx-8 sm:scroll-px-8 sm:px-8 md:scroll-px-0 md:mx-0 md:flex-col md:gap-0 md:overflow-visible md:border-t md:border-line md:p-0">
						{rules.map((r, i) => {
							const active = i === index;
							return (
								<li key={r.id} className="shrink-0 snap-start md:shrink">
									<Link
										to="/rules"
										search={{ rule: i + 1 }}
										replace
										resetScroll={false}
										aria-current={active ? "page" : undefined}
										aria-controls={panelId}
										className={`group relative flex min-h-11 items-baseline gap-3 rounded-md border px-4 py-3 text-left transition-colors md:rounded-none md:border-0 md:border-b md:border-line md:px-4 md:py-5 ${
											active
												? "border-accent/60 bg-surface text-ink"
												: "border-line text-ink-2 hover:text-ink md:hover:bg-surface/50"
										}`}
									>
										<span
											aria-hidden="true"
											className={`absolute inset-y-0 left-0 hidden w-0.5 bg-accent transition-opacity md:block ${
												active ? "opacity-100" : "opacity-0"
											}`}
										/>
										<span
											className={`font-mono text-xs ${active ? "text-accent" : "text-ink-2"}`}
										>
											{pad(i + 1)}
										</span>
										<span className="whitespace-nowrap font-display text-base font-medium tracking-tight md:whitespace-normal md:text-lg">
											{r.title}
										</span>
									</Link>
								</li>
							);
						})}
					</ol>
				</div>
			</nav>

			<article
				id={panelId}
				aria-live="polite"
				className="ticks min-h-64 min-w-0 p-6 sm:p-10 md:col-span-8"
			>
				<p className="label">
					<span className="text-accent">{pad(index + 1)}</span> /{" "}
					{pad(rules.length)}
				</p>
				<h2 className="mt-5 font-display text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.05] font-medium tracking-[-0.02em] text-balance">
					{rule.title}
				</h2>
				{rule.paragraphs.length > 0 && (
					<div className="mt-8 max-w-2xl space-y-4 text-lg leading-relaxed text-ink-2 text-pretty">
						{rule.paragraphs.map((p, j) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: paragraphs of one CMS field; order is fixed
							<p key={`${rule.id}:${j}`} className="whitespace-pre-line">
								{p}
							</p>
						))}
					</div>
				)}
				{updatedAt && (
					<p className="mt-10 border-t border-line pt-5 font-mono text-xs text-ink-2">
						Rules updated {dateFormat.format(new Date(updatedAt))}
					</p>
				)}
			</article>
		</div>
	);
}

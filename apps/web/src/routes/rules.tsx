import { createFileRoute, Link } from "@tanstack/react-router";
import {
	type CSSProperties,
	type ReactNode,
	type RefObject,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { z } from "zod";
import { usePageMotion } from "#/components/PageMotion";
import { ButtonLink, CrownPip, EmptyState, PageHeader } from "#/components/ui";
import type { Game, GamesResult } from "#/lib/cms/games";
import type { Rule, RulesResult } from "#/lib/cms/rules";
import { getRulesAndGames } from "#/lib/cms/rules.functions";
import { publicPageHead, siteFromMatches, useSite } from "#/lib/cms/useSite";

const searchSchema = z.object({
	/** 1-based position of the open rule; the first one when missing or invalid. */
	rule: z.coerce.number().int().min(1).optional().catch(undefined),
});

export const Route = createFileRoute("/rules")({
	validateSearch: searchSchema,
	// One canonical address for every ?rule= link, so search engines see one page.
	head: ({ matches }) =>
		publicPageHead(matches, {
			name: "Rules & Games",
			path: "/rules",
			description: siteFromMatches(matches)?.rules.lead,
		}),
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
	usePageMotion();

	return (
		<>
			<PageHeader
				label={`${copy.rulesTab} & ${copy.gamesTab}`}
				heading={copy.heading}
				lead={copy.lead}
			/>

			<nav aria-label="On this page" className="border-b border-line">
				<ul className="stagger mx-auto grid max-w-7xl sm:grid-cols-2">
					<JumpLink
						href="#games"
						label={copy.gamesLabel}
						count={games.status === "ok" ? games.games.length : null}
					/>
					<JumpLink
						href="#rules"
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
					<SectionTitle id="games-title">{copy.gamesLabel}</SectionTitle>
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
					<SectionTitle id="rules-title">{copy.listLabel}</SectionTitle>
					<div className="mt-12 sm:mt-16">
						<RulesPanel result={rules} />
					</div>
				</div>
			</section>

			<section>
				<div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-5 py-16 sm:px-8">
					<p
						data-reveal="heading"
						className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-[-0.02em] text-balance"
					>
						{copy.closingHeading}
					</p>
					<div data-reveal="up" data-magnetic>
						<ButtonLink to="/chat">{copy.closingCta}</ButtonLink>
					</div>
				</div>
			</section>
		</>
	);
}

/** Index row under the heading: jumps to a section further down. */
function JumpLink({
	href,
	label,
	count,
}: {
	href: string;
	label: string;
	count: number | null;
}) {
	return (
		<li className="border-line not-last:border-b sm:not-last:border-r sm:not-last:border-b-0">
			<a
				href={href}
				className="group flex min-h-20 items-center gap-4 px-5 py-6 transition-colors hover:bg-bg-2 sm:px-8"
			>
				<CrownPip className="size-4 text-accent" />
				<span className="font-display text-xl font-bold tracking-[-0.01em]">
					{label}
				</span>
				{count !== null && (
					<span className="rounded-full bg-surface px-2.5 py-0.5 text-sm font-semibold text-ink-2 tabular-nums">
						{count}
					</span>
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

function SectionTitle({ id, children }: { id: string; children: ReactNode }) {
	return (
		<div>
			<h2
				id={id}
				data-reveal="heading"
				className="font-display text-[clamp(2rem,5vw,3.5rem)] leading-none font-extrabold tracking-[-0.03em]"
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
			<p className="frame p-6 text-ink-2 sm:p-8">
				The rules could not be loaded right now. Try again in a moment, or ask
				us in the chat.
			</p>
		);
	}
	if (result.rules.length === 0) {
		return (
			<div>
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
			<p className="frame p-6 text-ink-2 sm:p-8">
				The games could not be loaded right now. Try again in a moment, or ask
				us in the chat.
			</p>
		);
	}
	if (result.games.length === 0) {
		return (
			<div>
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
 * Round cover in a dashed coin-edge ring, number chip on the rim, name below. Circles pop
 * in row by row as they scroll into view; on hover the ring turns gold and slowly spins,
 * the cover zooms.
 */
function GameCircle({ game, index }: { game: Game; index: number }) {
	return (
		<li data-reveal-item="pop">
			<figure className="group flex flex-col items-center text-center">
				<div className="relative aspect-square w-full max-w-44">
					<span
						aria-hidden="true"
						className="absolute -inset-1.5 rounded-full border border-dashed border-line-strong transition-colors duration-300 group-hover:animate-[spin_14s_linear_infinite] group-hover:border-accent sm:-inset-2"
					/>
					<div className="relative size-full overflow-hidden rounded-full border border-line bg-bg shadow-[0_10px_30px_-12px_rgb(0_0_0/0.8)] transition-shadow duration-500 group-hover:shadow-[0_0_44px_-6px_rgb(245_194_58/0.4)]">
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
					<span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-accent/50 bg-bg px-2 py-0.5 text-[0.6875rem] font-bold text-accent tabular-nums transition-colors group-hover:bg-accent group-hover:text-bg">
						{index + 1}
					</span>
				</div>
				<figcaption className="mt-5 sm:mt-6">
					<span className="block font-display text-sm leading-tight font-bold text-balance transition-colors group-hover:text-accent sm:text-lg">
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
 *
 * Switching is animated: the highlight slides to the new title, the card stays put and
 * eases to the new height, and the new rule slides in from the side it comes from.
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
	const panelId = "rule-panel";

	// Which way the content slides: forward (from the right) or back (from the left).
	const previous = useRef(index);
	const direction = index >= previous.current ? "next" : "prev";
	useLayoutEffect(() => {
		previous.current = index;
	}, [index]);

	const list = useRef<HTMLOListElement>(null);
	const indicator = useSlidingIndicator(list, index);
	const body = useRef<HTMLDivElement>(null);
	const height = useAnimatedHeight(body);

	if (!rule) return null;

	return (
		<div className="grid gap-8 md:grid-cols-12 md:gap-10">
			<nav aria-label={label} className="min-w-0 md:col-span-4">
				<div className="md:sticky md:top-28">
					<ol
						ref={list}
						className="relative -mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 pb-2 sm:-mx-8 sm:scroll-px-8 sm:px-8 md:scroll-px-0 md:mx-0 md:flex-col md:gap-1 md:overflow-visible md:p-0"
					>
						{/* One highlight that moves between titles. Until it has measured
						    (and without JavaScript) the active title draws its own. */}
						<li
							aria-hidden="true"
							className="rule-indicator pointer-events-none absolute top-0 left-0 rounded-full border border-accent/50 bg-surface md:rounded-xl"
							style={indicator.style}
						/>
						{rules.map((r, i) => {
							const active = i === index;
							const ownHighlight = active && !indicator.ready;
							return (
								<li key={r.id} className="shrink-0 snap-start md:shrink">
									<Link
										to="/rules"
										search={{ rule: i + 1 }}
										replace
										resetScroll={false}
										data-rule-index={i}
										aria-current={active ? "page" : undefined}
										aria-controls={panelId}
										className={`group relative flex min-h-11 items-center gap-3 rounded-full border px-4 py-2.5 text-left transition-colors duration-300 md:rounded-xl md:px-4 md:py-4 ${
											ownHighlight
												? "border-accent/50 bg-surface text-ink"
												: active
													? "border-transparent text-ink"
													: "border-line text-ink-2 hover:text-ink md:border-transparent md:hover:bg-surface/60"
										}`}
									>
										<span
											className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold tabular-nums transition-colors duration-300 ${active ? "bg-accent text-bg" : "bg-surface-2 text-ink-2"}`}
										>
											{i + 1}
										</span>
										<span className="whitespace-nowrap font-display text-base font-semibold md:whitespace-normal md:text-lg">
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
				className="frame rule-card min-w-0 overflow-hidden md:col-span-8"
				style={height === null ? undefined : { height }}
			>
				<div ref={body} className="min-h-64 p-6 sm:p-10">
					<div key={rule.id} className="rule-in" data-direction={direction}>
						<p className="label">
							Rule <span className="text-accent">{index + 1}</span> of{" "}
							{rules.length}
						</p>
						<h2 className="mt-5 font-display text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.05] font-bold tracking-[-0.02em]">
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
					</div>
					{updatedAt && (
						<p className="mt-10 border-t border-line pt-5 text-xs text-ink-3">
							Rules updated {dateFormat.format(new Date(updatedAt))}
						</p>
					)}
				</div>
			</article>
		</div>
	);
}

/**
 * Places the shared highlight over the active title of `list` and keeps it there when
 * the layout changes (resize, phone ↔ desktop). The first placement doesn't animate.
 */
function useSlidingIndicator(
	list: RefObject<HTMLOListElement | null>,
	index: number,
) {
	const [box, setBox] = useState<{
		x: number;
		y: number;
		w: number;
		h: number;
		animate: boolean;
	} | null>(null);

	useLayoutEffect(() => {
		const ol = list.current;
		if (!ol) return;
		const place = (animate: boolean) => {
			const link = ol.querySelector<HTMLElement>(
				`[data-rule-index="${index}"]`,
			);
			if (!link) return;
			const next = {
				x: link.offsetLeft,
				y: link.offsetTop,
				w: link.offsetWidth,
				h: link.offsetHeight,
			};
			setBox((prev) => ({ ...next, animate: animate && prev !== null }));
		};
		// A change of rule glides; the first placement doesn't.
		place(true);
		// Layout changes (resize, phone ↔ desktop) snap. The observer also reports once
		// right away; skip that so it doesn't cut the glide short.
		let initial = true;
		const observer = new ResizeObserver(() => {
			if (initial) {
				initial = false;
				return;
			}
			place(false);
		});
		observer.observe(ol);
		return () => observer.disconnect();
	}, [list, index]);

	// Bring the active title into view in the sideways strip on phones.
	useLayoutEffect(() => {
		const ol = list.current;
		if (!ol || ol.scrollWidth <= ol.clientWidth) return;
		const link = ol.querySelector<HTMLElement>(`[data-rule-index="${index}"]`);
		if (!link) return;
		const target = link.offsetLeft - (ol.clientWidth - link.offsetWidth) / 2;
		const reduce = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		ol.scrollTo({ left: target, behavior: reduce ? "auto" : "smooth" });
	}, [list, index]);

	const style: CSSProperties = box
		? {
				width: box.w,
				height: box.h,
				transform: `translate(${box.x}px, ${box.y}px)`,
				transitionProperty: box.animate ? undefined : "none",
			}
		: { opacity: 0 };
	return { ready: box !== null, style };
}

/**
 * Height of `body`, kept in sync as its content changes, so the card around it can
 * transition between rules of different lengths. Null until measured (natural height).
 */
function useAnimatedHeight(body: RefObject<HTMLDivElement | null>) {
	const [height, setHeight] = useState<number | null>(null);
	useLayoutEffect(() => {
		const el = body.current;
		if (!el) return;
		const measure = () => setHeight(el.offsetHeight);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		return () => observer.disconnect();
	}, [body]);
	return height;
}

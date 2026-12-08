import { createFileRoute } from "@tanstack/react-router";
import { usePageMotion } from "#/components/PageMotion";
import { ButtonLink, CrownPip, PageHeader } from "#/components/ui";
import { publicPageHead, siteFromMatches, useSite } from "#/lib/cms/useSite";

export const Route = createFileRoute("/about")({
	head: ({ matches }) =>
		publicPageHead(matches, {
			name: "About",
			path: "/about",
			description: siteFromMatches(matches)?.about.lead,
		}),
	component: About,
});

function About() {
	const { about } = useSite();
	usePageMotion();
	return (
		<>
			<PageHeader label="About" heading={about.heading} lead={about.lead} />

			<section className="border-b border-line">
				<div className="mx-auto grid max-w-7xl gap-8 px-5 py-20 sm:px-8 md:grid-cols-12">
					<div className="md:col-span-4">
						<p data-reveal="label" className="label">
							{about.storyLabel}
						</p>
						<span
							aria-hidden="true"
							data-reveal="line"
							className="mt-5 block h-px w-24 bg-gradient-to-r from-accent/70 to-transparent"
						/>
					</div>
					<div className="max-w-[65ch] space-y-6 text-lg leading-relaxed text-ink-2 text-pretty md:col-span-8">
						{about.body.map((p, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: text split from one CMS field; order is fixed
							<p key={i} data-reveal-item>
								{p}
							</p>
						))}
					</div>
				</div>
			</section>

			<section
				data-spotlight
				className="spotlight border-b border-line bg-bg-2"
			>
				<div className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
					<h2
						data-reveal="heading"
						className="font-display text-[clamp(1.9rem,4.5vw,3rem)] leading-[1.04] font-bold tracking-[-0.025em]"
					>
						{about.valuesLabel}
					</h2>
					<dl className="mt-12 grid gap-x-10 gap-y-10 md:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]">
						{about.values.map((v) => (
							<div key={v.id} data-reveal-item className="pt-6 relative">
								<span
									aria-hidden="true"
									data-reveal="line"
									className="absolute inset-x-0 top-0 h-0.5 bg-accent/60"
								/>
								<dt className="flex items-center gap-3 font-display text-2xl font-bold tracking-[-0.015em]">
									<CrownPip className="size-4 text-accent" />
									{v.title}
								</dt>
								<dd className="mt-3 leading-relaxed text-ink-2 text-pretty">
									{v.summary}
								</dd>
							</div>
						))}
					</dl>
				</div>
			</section>

			<section>
				<div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-5 py-16 sm:px-8">
					<p
						data-reveal="heading"
						className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-[-0.02em] text-balance"
					>
						{about.closingHeading}
					</p>
					<div data-reveal="up" data-magnetic>
						<ButtonLink to="/chat">{about.closingCta}</ButtonLink>
					</div>
				</div>
			</section>
		</>
	);
}

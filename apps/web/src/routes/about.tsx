import { createFileRoute } from "@tanstack/react-router";
import { pad } from "#/components/nav";
import { ButtonLink, PageHeader, SectionLabel } from "#/components/ui";
import { pageTitle, useSite } from "#/lib/cms/useSite";

export const Route = createFileRoute("/about")({
	head: ({ matches }) => ({
		meta: [{ title: pageTitle("About", matches) }],
	}),
	component: About,
});

function About() {
	const { about } = useSite();
	return (
		<>
			<PageHeader
				index="02"
				label="About"
				heading={about.heading}
				lead={about.lead}
			/>

			<section className="border-b border-line">
				<div className="mx-auto grid max-w-7xl gap-8 px-5 py-20 sm:px-8 md:grid-cols-12">
					<div className="md:col-span-4">
						<SectionLabel index="A">{about.storyLabel}</SectionLabel>
					</div>
					<div className="space-y-6 text-lg leading-relaxed text-ink-2 md:col-span-7">
						{about.body.map((p, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: text split from one CMS field; order is fixed
							<p key={i}>{p}</p>
						))}
					</div>
				</div>
			</section>

			<section className="border-b border-line bg-bg-2">
				<div className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
					<SectionLabel index="B">{about.valuesLabel}</SectionLabel>
					<dl className="mt-10 grid gap-px overflow-hidden rounded-md border border-line bg-line md:grid-cols-3">
						{about.values.map((v, i) => (
							<div key={v.id} className="bg-bg-2 p-7 sm:p-8">
								<dt>
									<span className="font-mono text-xs text-accent">
										{pad(i + 1)}
									</span>
									<span className="mt-6 block font-display text-2xl font-medium tracking-tight">
										{v.title}
									</span>
								</dt>
								<dd className="mt-3 leading-relaxed text-ink-2">{v.summary}</dd>
							</div>
						))}
					</dl>
				</div>
			</section>

			<section>
				<div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-5 py-16 sm:px-8">
					<p className="font-display text-2xl font-medium tracking-tight">
						{about.closingHeading}
					</p>
					<ButtonLink to="/chat">{about.closingCta}</ButtonLink>
				</div>
			</section>
		</>
	);
}

import { Link } from "@tanstack/react-router";
import { useSite } from "#/lib/cms/useSite";
import { Logo } from "./Logo";
import { navItems } from "./nav";

export function SiteFooter({ className = "" }: { className?: string }) {
	const site = useSite();
	const year = new Date().getFullYear();
	return (
		<footer
			className={`velvet overflow-hidden border-t border-line bg-bg-2 ${className}`}
		>
			<div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-12">
				<div data-reveal-item className="md:col-span-6">
					<Logo />
					<p className="mt-6 max-w-sm leading-relaxed text-ink-2 text-pretty">
						{site.tagline}
					</p>
				</div>

				<nav aria-label="Footer" data-reveal-item className="md:col-span-3">
					<p className="label mb-4 text-accent">Pages</p>
					<ul className="space-y-1">
						{navItems.map((item) => (
							<li key={item.to}>
								<Link
									to={item.to}
									className="inline-block py-1.5 text-sm text-ink-2 transition-colors hover:text-accent"
								>
									{item.label}
								</Link>
							</li>
						))}
					</ul>
				</nav>

				<div data-reveal-item className="md:col-span-3">
					<p className="label mb-4 text-accent">Support</p>
					<ul className="space-y-1">
						<li>
							<Link
								to="/chat"
								className="inline-block py-1.5 text-sm text-ink-2 transition-colors hover:text-accent"
							>
								Open the chat
							</Link>
						</li>
						{site.chat.channels.map((c) => (
							<li key={c.href}>
								<a
									href={c.href}
									className="inline-block py-1.5 text-sm text-ink-2 transition-colors hover:text-accent"
								>
									{c.value}
								</a>
							</li>
						))}
					</ul>
				</div>
			</div>

			<div className="border-t border-line">
				<div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-8">
					<p className="text-xs text-ink-3">
						© {year} {site.name}
					</p>
				</div>
			</div>
		</footer>
	);
}

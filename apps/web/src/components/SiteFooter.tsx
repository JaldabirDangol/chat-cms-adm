import { Link } from "@tanstack/react-router";
import { useSite } from "#/lib/cms/useSite";
import { Logo } from "./Logo";
import { navItems } from "./nav";

export function SiteFooter({ className = "" }: { className?: string }) {
	const site = useSite();
	const year = new Date().getFullYear();
	return (
		<footer className={`border-t border-line bg-bg-2 ${className}`}>
			<div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-12">
				<div className="md:col-span-6">
					<Logo />
					<p className="mt-5 max-w-sm text-sm leading-relaxed text-ink-2">
						{site.tagline}
					</p>
				</div>

				<nav aria-label="Footer" className="md:col-span-3">
					<p className="label mb-4">Pages</p>
					<ul className="space-y-1">
						{navItems.map((item) => (
							<li key={item.to}>
								<Link
									to={item.to}
									className="inline-block py-1.5 text-sm text-ink-2 transition-colors hover:text-ink"
								>
									{item.label}
								</Link>
							</li>
						))}
					</ul>
				</nav>

				<div className="md:col-span-3">
					<p className="label mb-4">Support</p>
					<ul className="space-y-1">
						<li>
							<Link
								to="/chat"
								className="inline-block py-1.5 text-sm text-ink-2 hover:text-ink"
							>
								Open the chat
							</Link>
						</li>
						{site.chat.channels.map((c) => (
							<li key={c.href}>
								<a
									href={c.href}
									className="inline-block py-1.5 text-sm text-ink-2 hover:text-ink"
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
					<p className="font-mono text-xs text-ink-2">
						© {year} {site.name}
					</p>
					<p className="font-mono text-xs text-ink-2/60">
						{site.shortName} / web
					</p>
				</div>
			</div>
		</footer>
	);
}

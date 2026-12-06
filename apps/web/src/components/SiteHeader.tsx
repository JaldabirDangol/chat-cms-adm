import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import { useSite } from "#/lib/cms/useSite";
import { Logo } from "./Logo";
import { navItems, pad } from "./nav";

export function SiteHeader() {
	const site = useSite();
	const [open, setOpen] = useState(false);
	const menuId = useId();
	const pathname = useRouterState({ select: (s) => s.location.pathname });

	// Close the mobile menu after navigating.
	// biome-ignore lint/correctness/useExhaustiveDependencies: run on path change only
	useEffect(() => setOpen(false), [pathname]);

	// Escape closes; lock page scroll while open.
	useEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
		document.addEventListener("keydown", onKey);
		document.body.style.overflow = "hidden";
		return () => {
			document.removeEventListener("keydown", onKey);
			document.body.style.overflow = "";
		};
	}, [open]);

	return (
		<header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md">
			<div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
				<Link to="/" aria-label={`${site.name} — home`} className="rounded-md">
					<Logo />
				</Link>

				<nav aria-label="Main" className="hidden md:block">
					<ul className="flex items-center gap-1">
						{navItems.map((item, i) => (
							<li key={item.to}>
								<Link
									to={item.to}
									activeOptions={{ exact: true, includeSearch: false }}
									className="group flex items-baseline gap-2 rounded-md px-3 py-2 text-sm text-ink-2 transition-colors hover:text-ink data-[status=active]:text-ink"
								>
									<span className="font-mono text-[0.625rem] text-ink-2/60 group-data-[status=active]:text-accent">
										{pad(i + 1)}
									</span>
									{item.label}
								</Link>
							</li>
						))}
					</ul>
				</nav>

				<button
					type="button"
					className="grid size-11 place-items-center rounded-md border border-line md:hidden"
					aria-expanded={open}
					aria-controls={menuId}
					aria-label={open ? "Close menu" : "Open menu"}
					onClick={() => setOpen((v) => !v)}
				>
					<span className="relative block h-3 w-5" aria-hidden="true">
						<span
							className={`absolute left-0 h-px w-5 bg-ink transition-transform duration-300 ${open ? "top-1.5 rotate-45" : "top-0"}`}
						/>
						<span
							className={`absolute left-0 h-px w-5 bg-ink transition-transform duration-300 ${open ? "top-1.5 -rotate-45" : "top-3"}`}
						/>
					</span>
				</button>
			</div>

			{/* Mobile menu */}
			<div
				id={menuId}
				hidden={!open}
				className="fixed inset-x-0 top-16 bottom-0 bg-bg md:hidden"
			>
				<nav
					aria-label="Main"
					className="enter flex h-full flex-col px-5 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))]"
				>
					<ul className="flex flex-col">
						{navItems.map((item, i) => (
							<li key={item.to} className="border-b border-line">
								<Link
									to={item.to}
									activeOptions={{ exact: true, includeSearch: false }}
									className="group flex items-baseline gap-4 py-5 font-display text-4xl font-medium tracking-tight text-ink-2 data-[status=active]:text-ink"
								>
									<span className="font-mono text-xs text-ink-2/60 group-data-[status=active]:text-accent">
										{pad(i + 1)}
									</span>
									{item.label}
								</Link>
							</li>
						))}
					</ul>
					<p className="label mt-auto">{site.name}</p>
				</nav>
			</div>
		</header>
	);
}

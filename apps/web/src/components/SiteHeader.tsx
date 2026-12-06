import { Link, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useSite } from "#/lib/cms/useSite";
import { Logo } from "./Logo";
import { navItems } from "./nav";
import { CrownPip } from "./ui";

export function SiteHeader() {
	const site = useSite();
	const [open, setOpen] = useState(false);
	const menuId = useId();
	const pathname = useRouterState({ select: (s) => s.location.pathname });

	const header = useRef<HTMLElement>(null);
	const openRef = useRef(open);
	openRef.current = open;

	// Frosted shadow once the page moves; tuck away while reading down, back
	// on the first scroll up (from Nexora). Native scroll events fire under
	// Lenis too. Reduced motion keeps it in place (CSS).
	useEffect(() => {
		const el = header.current;
		if (!el) return;
		let last = window.scrollY;
		let frame = 0;
		const sync = () => {
			frame = 0;
			const y = window.scrollY;
			el.dataset.scrolled = String(y > 8);
			if (Math.abs(y - last) > 4) {
				el.dataset.hidden = String(y > 480 && y > last && !openRef.current);
				last = y;
			}
		};
		const onScroll = () => {
			if (!frame) frame = requestAnimationFrame(sync);
		};
		sync();
		window.addEventListener("scroll", onScroll, { passive: true });
		// Keyboard users tabbing into the header bring it back.
		const onFocus = () => {
			el.dataset.hidden = "false";
		};
		el.addEventListener("focusin", onFocus);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("scroll", onScroll);
			el.removeEventListener("focusin", onFocus);
		};
	}, []);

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
		<header
			ref={header}
			data-scrolled="false"
			data-hidden="false"
			className="site-header sticky top-0 z-40 border-b border-line bg-bg/90 backdrop-blur-md"
		>
			<div className="mx-auto flex h-[4.5rem] max-w-7xl items-center justify-between px-5 sm:px-8">
				<Link
					to="/"
					aria-label={`${site.name} — home`}
					className="rounded-full"
				>
					<Logo />
				</Link>

				<nav aria-label="Main" className="hidden md:block">
					<ul className="flex items-center gap-1">
						{navItems.map((item) =>
							item.to === "/chat" ? (
								<li key={item.to} className="ml-3">
									<Link
										to={item.to}
										className="btn-shine group inline-flex min-h-10 items-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-bg transition-[background-color,transform] duration-200 hover:bg-accent-hi active:scale-[0.97]"
									>
										<RollText>{item.label}</RollText>
										<span aria-hidden="true">→</span>
									</Link>
								</li>
							) : (
								<li key={item.to}>
									<Link
										to={item.to}
										activeOptions={{ exact: true, includeSearch: false }}
										className="group relative flex min-h-10 items-center rounded-full px-4 text-sm font-medium text-ink-2 transition-colors hover:text-ink data-[status=active]:text-ink"
									>
										<RollText>{item.label}</RollText>
										<CrownPip className="absolute -top-1 left-1/2 size-2.5 -translate-x-1/2 text-accent opacity-0 transition-[opacity,transform] duration-300 group-data-[status=active]:translate-y-0.5 group-data-[status=active]:opacity-100" />
									</Link>
								</li>
							),
						)}
					</ul>
				</nav>

				<button
					type="button"
					className="grid size-11 place-items-center rounded-full border border-line-strong md:hidden"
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
				className="velvet fixed inset-x-0 top-[4.5rem] bottom-0 bg-bg md:hidden"
			>
				<nav
					aria-label="Main"
					className="flex h-full flex-col px-5 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))]"
				>
					{/* Re-mounted per opening so the links cascade in each time. */}
					<ul key={String(open)} className="stagger flex flex-col">
						{navItems.map((item) => (
							<li key={item.to} className="border-b border-line">
								<Link
									to={item.to}
									activeOptions={{ exact: true, includeSearch: false }}
									className="group flex items-center gap-4 py-5 font-display text-4xl font-extrabold tracking-[-0.02em] text-ink-2 data-[status=active]:text-ink"
								>
									{item.label}
									<CrownPip className="size-5 text-accent opacity-0 group-data-[status=active]:opacity-100" />
								</Link>
							</li>
						))}
					</ul>
					<Logo className="mt-auto" />
				</nav>
			</div>
		</header>
	);
}

/**
 * Label that rolls on hover of the closest `.group`: it slides up and an
 * identical copy rises into place (`.roll` in styles.css). Screen readers
 * hear it once.
 */
function RollText({ children }: { children: ReactNode }) {
	return (
		<span className="roll">
			<span className="roll-track">
				<span>{children}</span>
				<span aria-hidden="true">{children}</span>
			</span>
		</span>
	);
}

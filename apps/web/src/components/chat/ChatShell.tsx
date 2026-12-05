import type { ReactNode } from "react";

/**
 * The chat frame. Mobile: full-screen under the site header (100dvh minus the
 * 64px header and its hairline). From md: a contained panel with HUD ticks.
 */
export function ChatShell({ children }: { children: ReactNode }) {
	return (
		<div className="relative mx-auto w-full md:max-w-[720px]">
			<div
				aria-hidden="true"
				className="ticks pointer-events-none absolute -inset-2 hidden md:block"
			/>
			<div className="relative flex h-[calc(100dvh-4rem-1px)] min-h-0 flex-col overflow-hidden bg-bg md:h-[min(820px,calc(100dvh-4rem-6rem))] md:min-h-[560px] md:rounded-lg md:border md:border-line md:bg-bg-2">
				{children}
			</div>
		</div>
	);
}

/** Centered, scrollable body for non-thread states (sign-in, errors). */
export function ShellBody({ children }: { children: ReactNode }) {
	return (
		<div className="chat-log flex min-h-0 flex-1 flex-col overflow-y-auto">
			<div className="dot-grid flex flex-1 flex-col justify-center px-5 py-10 sm:px-10">
				{children}
			</div>
		</div>
	);
}

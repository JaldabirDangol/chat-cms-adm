import type { AuthConfig, User } from "@lqz/chat-core/api/schemas";
import { Avatar } from "@lqz/chat-ui/Avatar";
import { LogoMark } from "@lqz/chat-ui/icons";
import type { ReactNode } from "react";
import { PasswordSignIn } from "#/components/PasswordSignIn";
import { inboxKeys } from "#/lib/inboxQueries";

function Brand() {
	return (
		<div className="flex items-center gap-3">
			<span className="grid size-10 place-items-center rounded-[6px] border border-line bg-surface text-accent">
				<LogoMark className="size-6" />
			</span>
			<span className="flex flex-col leading-none">
				<span className="font-display text-[0.95rem] font-bold tracking-tight">
					LQZ Inbox
				</span>
				<span className="mt-1 font-mono text-[0.625rem] tracking-[0.24em] text-ink-2">
					SUPPORT TEAM
				</span>
			</span>
		</div>
	);
}

/** Centered single-panel screen for everything before the inbox. */
export function Screen({ children }: { children: ReactNode }) {
	return (
		<main className="dot-grid grid h-dvh place-items-center overflow-y-auto px-5 py-10">
			<div className="ticks enter w-full max-w-md p-6 sm:p-8">
				<Brand />
				<div className="mt-10">{children}</div>
			</div>
		</main>
	);
}

export function SignInScreen({
	config,
	authError,
	onSignedIn,
}: {
	config: AuthConfig;
	authError: boolean;
	onSignedIn: () => void;
}) {
	return (
		<Screen>
			<p className="label flex items-center gap-3">
				<span className="text-accent">[ 01 ]</span> Sign in
			</p>
			<h1 className="mt-3 font-display text-[clamp(1.6rem,4vw,2rem)] leading-tight font-medium tracking-[-0.02em] text-balance">
				Answer customers from one shared inbox.
			</h1>
			<p className="mt-3 leading-relaxed text-ink-2 text-pretty">
				For the Lucy Queen Zone support team. Sign in with your team email and
				password.
			</p>
			{authError && (
				<p
					role="alert"
					className="mt-6 border-l-2 border-error bg-error/10 px-4 py-3 text-sm leading-relaxed text-ink"
				>
					Sign-in didn’t complete. Please try again.
				</p>
			)}
			{config.passwordLogin ? (
				<PasswordSignIn resetKeys={[inboxKeys.all]} onSignedIn={onSignedIn} />
			) : (
				<p className="mt-8 rounded-md border border-line-strong bg-surface px-4 py-3 text-sm leading-relaxed text-ink-2">
					Sign-in isn’t set up on the server yet. Ask whoever runs the API to
					set <code className="font-mono text-xs">AGENT_LOGIN_EMAIL</code> and{" "}
					<code className="font-mono text-xs">AGENT_LOGIN_PASSWORD</code>.
				</p>
			)}
		</Screen>
	);
}

export function CustomerScreen({
	user,
	onSignOut,
	signingOut,
}: {
	user: User;
	onSignOut: () => void;
	signingOut: boolean;
}) {
	return (
		<Screen>
			<p className="label flex items-center gap-2">
				<span className="inline-block size-1.5 rounded-full bg-warning" />
				Customer account
			</p>
			<h1 className="mt-3 font-display text-2xl leading-tight font-medium tracking-[-0.02em]">
				This dashboard is for the support team.
			</h1>
			<p className="mt-3 leading-relaxed text-ink-2">
				You’re signed in as a customer. To chat with support, use the chat on
				the Lucy Queen Zone website.
			</p>
			<div className="mt-6 flex items-center gap-3 rounded-md border border-line p-3">
				<Avatar name={user.name} src={user.avatarUrl} className="size-9" />
				<div className="min-w-0">
					<p className="truncate text-sm">{user.name}</p>
					<p className="truncate text-xs text-ink-2">{user.email}</p>
				</div>
			</div>
			<button
				type="button"
				onClick={onSignOut}
				disabled={signingOut}
				className="mt-6 inline-flex min-h-11 items-center rounded-md border border-line-strong px-5 text-sm text-ink transition-colors hover:border-ink-2 disabled:opacity-60"
			>
				{signingOut ? "Signing out…" : "Sign out"}
			</button>
		</Screen>
	);
}

export function OfflineScreen({
	onRetry,
	retrying,
}: {
	onRetry: () => void;
	retrying: boolean;
}) {
	return (
		<Screen>
			<div role="alert">
				<p className="label flex items-center gap-2">
					<span className="inline-block size-1.5 rounded-full bg-error" />
					Offline
				</p>
				<h1 className="mt-3 font-display text-2xl leading-tight font-medium tracking-[-0.02em]">
					Can’t reach the chat service.
				</h1>
				<p className="mt-3 leading-relaxed text-ink-2">
					The API isn’t answering. Check your connection, or that the API is
					running, and try again.
				</p>
				<button
					type="button"
					onClick={onRetry}
					disabled={retrying}
					className="mt-8 inline-flex min-h-11 items-center rounded-md bg-accent px-5 text-sm font-medium text-bg transition-[background-color,transform] duration-200 hover:bg-[#e4ff7a] active:scale-[0.98] disabled:opacity-60"
				>
					{retrying ? "Trying again…" : "Try again"}
				</button>
			</div>
		</Screen>
	);
}

/** App-shaped skeleton while we learn who is signed in. */
export function ShellSkeleton() {
	return (
		<div className="flex h-dvh" aria-busy="true">
			<output className="sr-only">Loading inbox…</output>
			<div className="hidden w-16 shrink-0 border-r border-line bg-bg-2 md:block" />
			<div className="w-full shrink-0 border-r border-line md:w-[320px] lg:w-[340px]">
				<div className="space-y-3 border-b border-line p-4">
					<div className="skeleton h-5 w-24 rounded-sm" />
					<div className="skeleton h-10 rounded-md" />
				</div>
				<ListSkeleton />
			</div>
			<div className="hidden flex-1 md:block" />
		</div>
	);
}

export function ListSkeleton({ rows = 7 }: { rows?: number }) {
	return (
		<ul aria-hidden="true" className="divide-y divide-line">
			{Array.from({ length: rows }, (_, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
				<li key={i} className="flex gap-3 px-4 py-3.5">
					<div className="skeleton size-10 shrink-0 rounded-full" />
					<div className="flex-1 space-y-2 pt-1">
						<div className="skeleton h-3 w-2/5 rounded-sm" />
						<div className="skeleton h-3 w-4/5 rounded-sm" />
					</div>
				</li>
			))}
		</ul>
	);
}

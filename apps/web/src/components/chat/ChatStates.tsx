import { SupportAvatar } from "@lqz/chat-ui/Avatar";
import { useSite } from "#/lib/cms/useSite";
import { ShellBody } from "./ChatShell";

/** Placeholder until the client knows whether the user is signed in. */
export function ChatSkeleton() {
	return (
		<div className="flex min-h-0 flex-1 flex-col" aria-busy="true">
			<output className="sr-only">Loading chat…</output>
			<div className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4">
				<div className="size-10 animate-pulse rounded-full bg-surface" />
				<div className="space-y-2">
					<div className="h-3 w-40 animate-pulse rounded-sm bg-surface" />
					<div className="h-2 w-20 animate-pulse rounded-sm bg-surface" />
				</div>
			</div>
			<div className="flex flex-1 flex-col justify-end gap-3 p-4 sm:p-6">
				<div className="flex items-end gap-2">
					<div className="size-8 animate-pulse rounded-full bg-surface" />
					<div className="h-14 w-3/5 animate-pulse rounded-[18px] bg-surface" />
				</div>
				<div className="ml-auto h-10 w-2/5 animate-pulse rounded-[18px] bg-surface" />
				<div className="ml-auto h-16 w-1/2 animate-pulse rounded-[18px] bg-surface" />
			</div>
			<div className="border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
				<div className="h-12 animate-pulse rounded-[22px] bg-surface" />
			</div>
		</div>
	);
}

type NoticeProps = {
	tone: "error" | "neutral";
	tag: string;
	heading: string;
	text: string;
	action?: { label: string; onClick: () => void; busy?: boolean };
	secondary?: { label: string; onClick: () => void };
};

export function ChatNotice({
	tone,
	tag,
	heading,
	text,
	action,
	secondary,
}: NoticeProps) {
	return (
		<ShellBody>
			<div className="enter mx-auto w-full max-w-md" role="alert">
				<SupportAvatar className="size-16" />
				<p className="label mt-8 flex items-center gap-2">
					<span
						className={`inline-block size-1.5 rounded-full ${tone === "error" ? "bg-error" : "bg-ink-2"}`}
					/>
					{tag}
				</p>
				<h2 className="mt-3 font-display text-[clamp(1.6rem,4vw,2rem)] leading-tight font-extrabold tracking-[-0.025em]">
					{heading}
				</h2>
				<p className="mt-3 leading-relaxed text-ink-2 text-pretty">{text}</p>
				{(action || secondary) && (
					<div className="mt-8 flex flex-wrap gap-3">
						{action && (
							<button
								type="button"
								onClick={action.onClick}
								disabled={action.busy}
								className="inline-flex min-h-12 items-center gap-3 rounded-full bg-accent px-6 text-sm font-semibold text-bg transition-[background-color,transform] duration-200 hover:bg-accent-hi active:scale-[0.98] disabled:opacity-60"
							>
								{action.busy ? "Trying again…" : action.label}
							</button>
						)}
						{secondary && (
							<button
								type="button"
								onClick={secondary.onClick}
								className="inline-flex min-h-12 items-center rounded-full border border-line-strong px-6 text-sm font-semibold text-ink transition-colors hover:border-accent-2/70"
							>
								{secondary.label}
							</button>
						)}
					</div>
				)}
			</div>
		</ShellBody>
	);
}

export function ChatOffline({
	onRetry,
	retrying,
}: {
	onRetry: () => void;
	retrying: boolean;
}) {
	const site = useSite();
	return (
		<ChatNotice
			tone="error"
			tag="Offline"
			heading={site.chat.offline.heading}
			text={site.chat.offline.text}
			action={{ label: "Try again", onClick: onRetry, busy: retrying }}
		/>
	);
}

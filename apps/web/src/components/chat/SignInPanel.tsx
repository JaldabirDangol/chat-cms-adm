import type { AuthConfig } from "@lqz/chat-core/api/schemas";
import { googleStartHref } from "@lqz/chat-core/chat/urls";
import { SupportAvatar } from "@lqz/chat-ui/Avatar";
import { GoogleSignIn } from "@lqz/chat-ui/GoogleSignIn";
import { useSite } from "#/lib/cms/useSite";
import { ShellBody } from "./ChatShell";

export function SignInPanel({
	config,
	authError,
	redirect = "/chat",
}: {
	config: AuthConfig;
	authError: boolean;
	/** Where Google sign-in returns to. */
	redirect?: string;
}) {
	const site = useSite();
	const { signIn } = site.chat;
	return (
		<ShellBody>
			<div className="enter mx-auto w-full max-w-md">
				<SupportAvatar className="size-16" />
				<p className="label mt-8 text-accent">Sign in</p>
				<h2 className="mt-3 font-display text-[clamp(1.75rem,4vw,2.25rem)] leading-tight font-extrabold tracking-[-0.025em]">
					{signIn.heading}
				</h2>
				<p className="mt-3 leading-relaxed text-ink-2 text-pretty">
					{signIn.text}
				</p>

				{authError && (
					<p
						role="alert"
						className="mt-6 rounded-xl border border-error/40 bg-error/10 px-4 py-3 text-sm leading-relaxed text-ink"
					>
						Google sign-in didn’t complete. Please try again.
					</p>
				)}

				<GoogleSignIn
					href={googleStartHref(redirect)}
					enabled={config.google}
				/>
			</div>
		</ShellBody>
	);
}

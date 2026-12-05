import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { site } from "#/content/site";
import { isApiError } from "#/lib/api/client";
import { devLogin } from "#/lib/api/endpoints";
import { type AuthConfig, devLoginInputSchema } from "#/lib/api/schemas";
import { chatKeys } from "#/lib/chat/queries";
import { googleStartHref } from "#/lib/chat/urls";
import { SupportAvatar } from "./Avatar";
import { ShellBody } from "./ChatShell";
import { GoogleIcon } from "./icons";

export function SignInPanel({
	config,
	authError,
	onSignedIn,
}: {
	config: AuthConfig;
	authError: boolean;
	onSignedIn: () => void;
}) {
	const { signIn } = site.chat;
	return (
		<ShellBody>
			<div className="enter mx-auto w-full max-w-md">
				<SupportAvatar className="size-12" />
				<p className="label mt-8 flex items-center gap-3">
					<span className="text-accent">[ 01 ]</span> Sign in
				</p>
				<h2 className="mt-3 font-display text-[clamp(1.6rem,4vw,2.1rem)] leading-tight font-medium tracking-[-0.02em] text-balance">
					{signIn.heading}
				</h2>
				<p className="mt-3 leading-relaxed text-ink-2 text-pretty">
					{signIn.text}
				</p>

				{authError && (
					<p
						role="alert"
						className="mt-6 border-l-2 border-error bg-error/10 px-4 py-3 text-sm leading-relaxed text-ink"
					>
						Google sign-in didn’t complete. Please try again.
					</p>
				)}

				{config.google && (
					<a
						href={googleStartHref("/chat")}
						className="mt-8 flex min-h-12 w-full items-center justify-center gap-3 rounded-md bg-accent px-5 text-sm font-medium text-bg transition-[background-color,transform] duration-200 hover:bg-[#e4ff7a] active:scale-[0.98]"
					>
						<span className="grid size-6 place-items-center rounded-full bg-white">
							<GoogleIcon />
						</span>
						Continue with Google
					</a>
				)}

				{config.devLogin && <DevSignIn onSignedIn={onSignedIn} />}
			</div>
		</ShellBody>
	);
}

function DevSignIn({ onSignedIn }: { onSignedIn: () => void }) {
	const qc = useQueryClient();
	const id = useId();
	const [email, setEmail] = useState("");
	const [name, setName] = useState("");
	const [error, setError] = useState<string | null>(null);

	const mutation = useMutation({
		mutationFn: devLogin,
		onSuccess: (user) => {
			qc.removeQueries({ queryKey: chatKeys.all });
			qc.setQueryData(chatKeys.me, user);
			onSignedIn();
		},
		onError: (e) =>
			setError(
				isApiError(e) && e.isUnavailable
					? "Can’t reach the chat service."
					: isApiError(e)
						? e.message
						: "Sign-in failed.",
			),
	});

	const submit = (e: FormEvent) => {
		e.preventDefault();
		const parsed = devLoginInputSchema.safeParse({ email, name });
		if (!parsed.success) {
			setError(parsed.error.issues[0]?.message ?? "Check the fields.");
			return;
		}
		setError(null);
		mutation.mutate(parsed.data);
	};

	const field =
		"mt-1.5 block min-h-11 w-full rounded-md border border-line-strong bg-bg px-3 text-base text-ink placeholder:text-ink-2/60 transition-colors focus:border-accent-2 focus:outline-none sm:text-sm";

	return (
		<form
			onSubmit={submit}
			noValidate
			className="mt-8 rounded-md border border-dashed border-line-strong p-5"
			aria-labelledby={`${id}-title`}
		>
			<p id={`${id}-title`} className="label flex items-center gap-2">
				<span className="rounded-sm bg-warning/15 px-1.5 py-0.5 text-warning">
					Dev
				</span>
				Dev sign-in — local only
			</p>
			<p className="mt-2 text-sm leading-relaxed text-ink-2">
				Enabled because the API runs with{" "}
				<code className="font-mono text-xs">DEV_LOGIN=true</code>. Signs in any
				email without Google.
			</p>
			<div className="mt-4 grid gap-3 sm:grid-cols-2">
				<label className="block text-sm text-ink-2">
					Email
					<input
						type="email"
						autoComplete="email"
						inputMode="email"
						value={email}
						onChange={(e) => setEmail(e.target.value)}
						className={field}
						placeholder="player@example.com"
						required
					/>
				</label>
				<label className="block text-sm text-ink-2">
					Name
					<input
						type="text"
						autoComplete="name"
						value={name}
						onChange={(e) => setName(e.target.value)}
						className={field}
						placeholder="Display name"
						required
						maxLength={80}
					/>
				</label>
			</div>
			{error && (
				<p role="alert" className="mt-3 text-sm text-error">
					{error}
				</p>
			)}
			<button
				type="submit"
				disabled={mutation.isPending}
				className="mt-4 inline-flex min-h-11 items-center rounded-md border border-line-strong px-5 text-sm text-ink transition-[border-color,transform] duration-200 hover:border-ink-2 active:scale-[0.98] disabled:opacity-60"
			>
				{mutation.isPending ? "Signing in…" : "Dev sign-in"}
			</button>
		</form>
	);
}

import { isApiError } from "@lqz/chat-core/api/client";
import { passwordLogin } from "@lqz/chat-core/api/endpoints";
import { passwordLoginInputSchema } from "@lqz/chat-core/api/schemas";
import { chatKeys } from "@lqz/chat-core/chat/queries";
import {
	type QueryKey,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import { type FormEvent, useState } from "react";

/** Agent email + password sign-in (POST /api/auth/password). */
export function PasswordSignIn({
	onSignedIn,
	resetKeys,
}: {
	onSignedIn: () => void;
	/** Caches to drop before the new user is set (previous user's data). */
	resetKeys: QueryKey[];
}) {
	const qc = useQueryClient();
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);

	const mutation = useMutation({
		mutationFn: passwordLogin,
		onSuccess: (user) => {
			for (const queryKey of resetKeys) qc.removeQueries({ queryKey });
			qc.setQueryData(chatKeys.me, user);
			onSignedIn();
		},
		onError: (e) => {
			setPassword("");
			setError(
				isApiError(e) && e.isUnavailable
					? "Can’t reach the chat service."
					: isApiError(e) && e.status === 429
						? "Too many attempts. Wait a minute and try again."
						: isApiError(e)
							? e.message
							: "Sign-in failed. Please try again.",
			);
		},
	});

	const submit = (e: FormEvent) => {
		e.preventDefault();
		const parsed = passwordLoginInputSchema.safeParse({ email, password });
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
		<form onSubmit={submit} noValidate className="mt-8 grid gap-4">
			<label className="block text-sm text-ink-2">
				Email
				<input
					type="email"
					name="email"
					autoComplete="username"
					inputMode="email"
					value={email}
					onChange={(e) => setEmail(e.target.value)}
					className={field}
					required
				/>
			</label>
			<label className="block text-sm text-ink-2">
				Password
				<input
					type="password"
					name="password"
					autoComplete="current-password"
					value={password}
					onChange={(e) => setPassword(e.target.value)}
					className={field}
					required
					maxLength={200}
				/>
			</label>
			{error && (
				<p
					role="alert"
					className="rounded-xl border border-error/40 bg-error/10 px-4 py-3 text-sm leading-relaxed text-ink"
				>
					{error}
				</p>
			)}
			<button
				type="submit"
				disabled={mutation.isPending}
				className="mt-2 flex min-h-12 w-full items-center justify-center rounded-full bg-accent px-5 text-sm font-semibold text-bg transition-[background-color,transform] duration-200 hover:bg-accent-hi active:scale-[0.98] disabled:opacity-60"
			>
				{mutation.isPending ? "Signing in…" : "Sign in"}
			</button>
		</form>
	);
}

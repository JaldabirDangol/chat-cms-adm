import { isApiError } from "@lqz/chat-core/api/client";
import { devLogin } from "@lqz/chat-core/api/endpoints";
import { devLoginInputSchema } from "@lqz/chat-core/api/schemas";
import { chatKeys } from "@lqz/chat-core/chat/queries";
import {
	type QueryKey,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";

/**
 * Development-only sign-in (any email, no Google), collapsed by default.
 * Apps render it only in dev builds (`import.meta.env.DEV`) AND when the API
 * reports `devLogin: true` (which the API refuses on https).
 */
export function DevSignIn({
	onSignedIn,
	resetKeys,
}: {
	onSignedIn: () => void;
	/** Caches to drop before the new user is set (previous user's data). */
	resetKeys: QueryKey[];
}) {
	const qc = useQueryClient();
	const id = useId();
	const [email, setEmail] = useState("");
	const [name, setName] = useState("");
	const [error, setError] = useState<string | null>(null);

	const mutation = useMutation({
		mutationFn: devLogin,
		onSuccess: (user) => {
			for (const queryKey of resetKeys) qc.removeQueries({ queryKey });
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
		<details className="group mt-10 border-t border-line pt-4">
			<summary className="label flex min-h-11 cursor-pointer list-none items-center gap-2 select-none hover:text-ink [&::-webkit-details-marker]:hidden">
				<span className="rounded-sm bg-warning/15 px-1.5 py-0.5 text-warning">
					Dev
				</span>
				Developer sign-in
				<span
					aria-hidden="true"
					className="ml-auto transition-transform group-open:rotate-90"
				>
					›
				</span>
			</summary>
			<form
				onSubmit={submit}
				noValidate
				className="mt-2 rounded-md border border-dashed border-line-strong p-5"
				aria-labelledby={`${id}-title`}
			>
				<p id={`${id}-title`} className="sr-only">
					Developer sign-in
				</p>
				<p className="text-sm leading-relaxed text-ink-2">
					Enabled because the API runs with{" "}
					<code className="tabular-nums text-xs">DEV_LOGIN=true</code>. Signs in
					any email without Google.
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
		</details>
	);
}

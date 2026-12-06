import { GoogleIcon } from "./icons";

/**
 * Primary sign-in action. Always shown so the sign-in screen looks the same
 * everywhere; when the server has no Google client configured it renders as
 * unavailable with an honest note instead of a link that would fail.
 */
export function GoogleSignIn({
	href,
	enabled,
}: {
	href: string;
	enabled: boolean;
}) {
	const look =
		"mt-8 flex min-h-12 w-full items-center justify-center gap-3 rounded-full px-5 text-[0.9375rem] font-semibold";
	const mark = (
		<span className="grid size-6 place-items-center rounded-full bg-white">
			<GoogleIcon />
		</span>
	);
	if (enabled) {
		return (
			<a
				href={href}
				className={`${look} bg-accent text-bg transition-[background-color,transform] duration-200 hover:bg-accent-hi active:scale-[0.98]`}
			>
				{mark}
				Continue with Google
			</a>
		);
	}
	return (
		<>
			<button
				type="button"
				disabled
				aria-describedby="google-unavailable"
				className={`${look} cursor-not-allowed border border-line-strong bg-surface text-ink-2`}
			>
				{mark}
				Continue with Google
			</button>
			<p
				id="google-unavailable"
				className="mt-2 text-center text-xs text-ink-2"
			>
				Google sign-in isn’t available yet. Please check back shortly.
			</p>
		</>
	);
}

/**
 * Deep links into the app. `lqzone://auth?…` is the end of the Google sign-in handoff: the
 * auth session (src/auth/google.ts) reads it, so the router must not try to open an
 * "/auth" screen. If Android had to restart the app meanwhile, open the start screen.
 */
export function redirectSystemPath({
	path,
	initial,
}: {
	path: string;
	initial: boolean;
}): string | null {
	try {
		if (/^(lqzone:\/\/auth|\/?auth)(\/|\?|#|$)/i.test(path)) {
			return initial ? "/" : null;
		}
		return path;
	} catch {
		return "/";
	}
}

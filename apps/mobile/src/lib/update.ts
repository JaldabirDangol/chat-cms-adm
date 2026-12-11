/**
 * Forced update for the customer app (docs/phases/09-mobile-plan.md §5.3): the API's
 * `/api/app/config` names the oldest accepted version (`minVersion.customer`, set by the
 * owner in Mino) and where to download the new APK (`download.customer`).
 */
import type { AppConfig } from "@lqz/chat-core/api/mobileAuth";
import { isUpdateRequired } from "@lqz/mobile-kit/platform";

/** The minimum version to install, or null when this build may run (or the check failed). */
export function requiredCustomerVersion(
	appVersion: string,
	config: AppConfig | undefined,
): string | null {
	const min = config?.minVersion.customer;
	return min && isUpdateRequired(appVersion, min) ? min : null;
}

/** The APK link for the update button: only an http(s) URL, else null. */
export function customerDownloadUrl(config: AppConfig | undefined): string | null {
	const raw = config?.download?.customer;
	if (!raw) return null;
	try {
		const url = new URL(raw);
		return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
	} catch {
		return null;
	}
}

/**
 * Forced update for the team app (docs/phases/09-mobile-plan.md §5.3): the API's
 * `/api/app/config` names the oldest team app version it accepts (`minVersion.team`).
 */
import type { AppConfig } from "@lqz/chat-core/api/mobileAuth";
import { isUpdateRequired } from "@lqz/mobile-kit/platform";

/** The minimum version to install, or null when this build may run (or the check failed). */
export function requiredTeamVersion(
	appVersion: string,
	config: AppConfig | undefined,
): string | null {
	const min = config?.minVersion.team;
	return min && isUpdateRequired(appVersion, min) ? min : null;
}

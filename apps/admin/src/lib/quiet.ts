/** Quiet players helpers (docs/api/agent-v1.md). */
import { type QuietDays, quietDayChoices } from "@lqz/chat-core/api/schemas";

export const DEFAULT_QUIET_DAYS: QuietDays = 7;

/** A `days` search param, or the default when missing or not one of the choices. */
export function parseQuietDays(v: unknown): QuietDays {
	const n = Number(v);
	return quietDayChoices.find((d) => d === n) ?? DEFAULT_QUIET_DAYS;
}

/** Whole days between `iso` and `now` (never negative). */
export function daysSince(iso: string, now: Date): number {
	const ms = now.getTime() - Date.parse(iso);
	return Math.max(0, Math.floor(ms / 86_400_000));
}

/** "Last message 12 days ago", "Last message 1 day ago". */
export function lastMessageLabel(iso: string, now: Date): string {
	const d = daysSince(iso, now);
	return `Last message ${d} ${d === 1 ? "day" : "days"} ago`;
}

/** "3 players haven’t written in 30 days" / "1 player hasn’t …". */
export function quietSummary(total: number, days: QuietDays): string {
	return total === 1
		? `1 player hasn’t written in ${days} days`
		: `${total} players haven’t written in ${days} days`;
}

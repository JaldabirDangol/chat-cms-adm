/**
 * Messaging quiet players (docs/api/outreach-v1.md): who can be picked, and words for the
 * screens. The API enforces the same rules; these only keep the screens honest.
 */
import type {
	OutreachChannel,
	OutreachConfig,
	OutreachResult,
	OutreachSkipReason,
	QuietCustomer,
} from "../api/schemas";
import { daysSince } from "./quiet";

const DAY = 86_400_000;

export type Eligibility =
	| { ok: true }
	| {
			ok: false;
			reason: Exclude<OutreachSkipReason, "not_found">;
			/** When the player can be picked again (cooldown), if known. */
			until: Date | null;
	  };

/** Whether `c` can be reached on `channel` now. */
export function eligibility(
	c: QuietCustomer,
	channel: OutreachChannel,
	cfg: Pick<OutreachConfig, "minQuietDays" | "cooldownDays">,
	now: Date,
): Eligibility {
	const lastMessage = Date.parse(c.lastMessageAt);
	if (now.getTime() - lastMessage < cfg.minQuietDays * DAY) {
		return {
			ok: false,
			reason: "not_quiet",
			until: new Date(lastMessage + cfg.minQuietDays * DAY),
		};
	}
	if (channel === "email" && c.emailUnsubscribed) {
		return { ok: false, reason: "unsubscribed", until: null };
	}
	const reached = c.lastReached[channel];
	if (reached) {
		const at = Date.parse(reached);
		if (now.getTime() - at < cfg.cooldownDays * DAY) {
			return {
				ok: false,
				reason: "reached_recently",
				until: new Date(at + cfg.cooldownDays * DAY),
			};
		}
	}
	return { ok: true };
}

const dayFmt = new Intl.DateTimeFormat("en", {
	day: "numeric",
	month: "short",
});

/** Why a player can't be picked, for a row: "Quiet 9 days, too recent — from Dec 22". */
export function ineligibleLabel(
	e: Exclude<Eligibility, { ok: true }>,
	c: QuietCustomer,
	channel: OutreachChannel,
	now: Date,
): string {
	const from = e.until ? ` — from ${dayFmt.format(e.until)}` : "";
	switch (e.reason) {
		case "not_quiet": {
			const d = daysSince(c.lastMessageAt, now);
			return `Quiet ${d} ${d === 1 ? "day" : "days"}, too recent${from}`;
		}
		case "unsubscribed":
			return "Unsubscribed from emails";
		case "reached_recently": {
			const at = c.lastReached[channel];
			const d = at ? daysSince(at, now) : 0;
			const when = d === 0 ? "today" : d === 1 ? "1 day ago" : `${d} days ago`;
			return `${channel === "chat" ? "Messaged" : "Emailed"} ${when}${from}`;
		}
	}
}

/** "Hi {name}" → "Hi Ana", for previews. The API fills in the real name. */
export function fillName(text: string, name: string): string {
	return text.replaceAll("{name}", name.trim());
}

const reasonWords: Record<OutreachSkipReason, string> = {
	not_found: "no longer a player",
	not_quiet: "wrote to us recently",
	reached_recently: "reached recently",
	unsubscribed: "unsubscribed",
};

/** One line after a send: "Sent to 3 players. 1 skipped (reached recently)." */
export function resultSummary(
	results: OutreachResult[],
	channel: OutreachChannel,
): string {
	const done = results.filter((r) => r.status !== "skipped").length;
	const skipped = results.filter((r) => r.status === "skipped");
	const players = (n: number) => `${n} ${n === 1 ? "player" : "players"}`;
	const parts: string[] = [];
	if (done > 0) {
		parts.push(
			channel === "chat"
				? `Sent to ${players(done)}.`
				: `Email on its way to ${players(done)}.`,
		);
	}
	if (skipped.length > 0) {
		const counts = new Map<string, number>();
		for (const r of skipped) {
			const w = reasonWords[r.reason ?? "not_found"];
			counts.set(w, (counts.get(w) ?? 0) + 1);
		}
		const why = [...counts]
			.map(([w, n]) => (counts.size > 1 ? `${n} ${w}` : w))
			.join(", ");
		parts.push(
			`${done === 0 ? "Nobody was reached: " : ""}${skipped.length} skipped (${why}).`,
		);
	}
	return parts.join(" ");
}

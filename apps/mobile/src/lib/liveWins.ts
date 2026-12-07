/** Live wins in the customer app (docs/api/live-wins-v1.md). */
import { relativeTime } from "@lqz/chat-core/chat/inbox";
import type { Game } from "./cms";

const key = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** The website's game a win names (wins store free text), for its picture. */
export function gameOfWin(
	name: string,
	games: readonly Game[],
): Game | undefined {
	return games.find((g) => key(g.name) === key(name));
}

/** "Just now", "4m ago", "2d ago", "Dec 3". */
export function wonLabel(iso: string, now: Date): string {
	const rel = relativeTime(iso, now);
	if (rel === "now") return "Just now";
	return /^\d+[mhd]$/.test(rel) ? `${rel} ago` : rel;
}

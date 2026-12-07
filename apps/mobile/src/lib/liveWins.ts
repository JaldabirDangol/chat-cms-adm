/** Live wins in the customer app (docs/api/live-wins-v1.md). */
import { relativeTime } from "@lqz/chat-core/chat/inbox";

/** "Just now", "4m ago", "2d ago", "Dec 3". */
export function wonLabel(iso: string, now: Date): string {
	const rel = relativeTime(iso, now);
	if (rel === "now") return "Just now";
	return /^\d+[mhd]$/.test(rel) ? `${rel} ago` : rel;
}

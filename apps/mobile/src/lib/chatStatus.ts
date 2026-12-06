/** The chat header's status line (same wording as the website's ConnectionStatus). */
export type ChatStatusView = {
	tone: "online" | "away" | "offline" | "connecting";
	text: string;
};

export function chatStatusView(
	state: "connecting" | "online" | "offline",
	hasConnected: boolean,
	agentsOnline: boolean | null,
): ChatStatusView {
	if (state === "online") {
		if (agentsOnline === true)
			return { tone: "online", text: "Support online" };
		if (agentsOnline === false) {
			return { tone: "away", text: "Support away — we’ll reply here" };
		}
		return { tone: "online", text: "Connected" };
	}
	if (state === "offline")
		return { tone: "offline", text: "Offline — retrying" };
	return {
		tone: "connecting",
		text: hasConnected ? "Reconnecting…" : "Connecting…",
	};
}

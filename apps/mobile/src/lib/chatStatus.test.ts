import { expect, test } from "bun:test";
import { chatStatusView } from "./chatStatus";

test("status line mirrors the website", () => {
	expect(chatStatusView("online", true, true)).toEqual({
		tone: "online",
		text: "Support online",
	});
	expect(chatStatusView("online", true, false).text).toBe(
		"Support away — we’ll reply here",
	);
	expect(chatStatusView("online", true, null).text).toBe("Connected");
	expect(chatStatusView("offline", true, true)).toEqual({
		tone: "offline",
		text: "Offline — retrying",
	});
	expect(chatStatusView("connecting", false, null).text).toBe("Connecting…");
	expect(chatStatusView("connecting", true, null).text).toBe("Reconnecting…");
});

/** Chime, buzz and system notifications for messages from the team (mobile-kit/alerts). */
import {
	registerPushDevice,
	unregisterPushDevice,
} from "@lqz/chat-core/api/endpoints";
import { createMessageAlerts } from "@lqz/mobile-kit/alerts";
import { color } from "@lqz/mobile-kit/theme";
import { appStorage } from "./storage";

export const alerts = createMessageAlerts({
	storage: appStorage,
	color: color.accent,
	push: { register: registerPushDevice, unregister: unregisterPushDevice },
});

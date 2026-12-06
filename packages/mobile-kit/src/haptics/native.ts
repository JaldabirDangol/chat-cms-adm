import * as ExpoHaptics from "expo-haptics";
import { createHaptics, type Haptic, type Haptics } from "./events";

/** expo-haptics behind the shared event map. */
export function expoHapticDriver(h: Haptic): Promise<void> {
	switch (h.kind) {
		case "impact":
			return ExpoHaptics.impactAsync(
				h.style === "medium"
					? ExpoHaptics.ImpactFeedbackStyle.Medium
					: ExpoHaptics.ImpactFeedbackStyle.Light,
			);
		case "notification":
			return ExpoHaptics.notificationAsync(
				h.type === "success"
					? ExpoHaptics.NotificationFeedbackType.Success
					: h.type === "warning"
						? ExpoHaptics.NotificationFeedbackType.Warning
						: ExpoHaptics.NotificationFeedbackType.Error,
			);
		case "selection":
			return ExpoHaptics.selectionAsync();
	}
}

/** Device haptics; pass `enabled` to follow a user setting. */
export function createDeviceHaptics(enabled?: () => boolean): Haptics {
	return createHaptics(expoHapticDriver, enabled);
}

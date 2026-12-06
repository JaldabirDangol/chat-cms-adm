/**
 * Build-time settings of the team app. Dev defaults: the local API and website through
 * `adb reverse` (scripts/dev-team.sh), so on the phone `localhost` is the laptop. Set
 * EXPO_PUBLIC_API_URL / EXPO_PUBLIC_SITE_URL for another server (the deployed one).
 */
import { clientHeaderValue } from "@lqz/mobile-kit/platform";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { deviceName } from "./lib/device";

/** The Go API (`/api/...`, WebSocket, files). */
export const API_URL =
	process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8080";

/** The website, for public CMS JSON (game names for the live wins suggestions). */
export const SITE_URL =
	process.env.EXPO_PUBLIC_SITE_URL ?? "http://localhost:3000";

/** This build's version (app.json `expo.version`), compared with `/api/app/config`. */
export const APP_VERSION = Constants.expoConfig?.version ?? "0.0.0";

/**
 * `X-Client: lqz-mobile/<version> (<platform>; team)`. It must start with `lqz-mobile/`:
 * the API only lets cookieless app requests past its Origin check with that prefix.
 */
export const CLIENT_HEADER = clientHeaderValue({
	app: "lqz-mobile",
	version: APP_VERSION,
	platform: Platform.OS,
	variant: "team",
});

/** Shown in "signed-in devices" (sessions.device_name). */
export const DEVICE_NAME = deviceName(
	Platform.OS,
	Platform.constants as Record<string, unknown>,
);

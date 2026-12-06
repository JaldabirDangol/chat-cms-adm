/**
 * Build-time settings. Dev defaults: the local API and website through `adb reverse`
 * (scripts/dev-mobile.sh), so on the phone `localhost` is the laptop. Set
 * EXPO_PUBLIC_API_URL / EXPO_PUBLIC_SITE_URL for another server (the deployed one,
 * phase 8).
 */
import { clientHeaderValue } from "@lqz/mobile-kit/platform";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { deviceName } from "./lib/device";

/** The Go API (`/api/...`, WebSocket, files). */
export const API_URL =
	process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8080";

/** The website, for the public CMS JSON (`/content/*.json`, docs/api/cms-v1.md). */
export const SITE_URL =
	process.env.EXPO_PUBLIC_SITE_URL ?? "http://localhost:3000";

/** This build's version (app.json `expo.version`), compared with `/api/app/config`. */
export const APP_VERSION = Constants.expoConfig?.version ?? "0.0.0";

/** `X-Client: lqz-mobile/<version> (<platform>)` (plan §5.3). */
export const CLIENT_HEADER = clientHeaderValue({
	app: "lqz-mobile",
	version: APP_VERSION,
	platform: Platform.OS,
});

/** Shown in "signed-in devices" (sessions.device_name). */
export const DEVICE_NAME = deviceName(
	Platform.OS,
	Platform.constants as Record<string, unknown>,
);

/**
 * The session (bearer token + last known user) in SecureStore: Android Keystore / iOS
 * Keychain, never in plain storage (plan §2 "Storage", §6.7 "Security").
 */
import * as SecureStore from "expo-secure-store";
import {
	parseStoredSession,
	type StoredSession,
	serializeSession,
} from "../lib/session";

const KEY = "lqz.team.session.v1";
const OPTIONS: SecureStore.SecureStoreOptions = {
	keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export async function loadSession(): Promise<StoredSession | null> {
	try {
		return parseStoredSession(await SecureStore.getItemAsync(KEY, OPTIONS));
	} catch {
		return null;
	}
}

export async function saveSession(session: StoredSession): Promise<void> {
	await SecureStore.setItemAsync(KEY, serializeSession(session), OPTIONS);
}

export async function clearSession(): Promise<void> {
	try {
		await SecureStore.deleteItemAsync(KEY, OPTIONS);
	} catch {
		// Nothing stored.
	}
}

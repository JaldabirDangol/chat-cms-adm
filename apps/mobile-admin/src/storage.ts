/**
 * Durable key-value storage for the chat outbox (chat-core's `OutboxStore` needs a
 * synchronous `getItem`/`setItem`, like localStorage). expo-sqlite's key-value store has a
 * synchronous API and is pinned by the Expo SDK; see DECISIONS.md (2026-12-06, customer app)
 * for why it replaced MMKV from the plan. The session token is NOT stored here: it lives in
 * SecureStore (src/auth/tokenStore.ts).
 */
import type { KeyValueStorage } from "@lqz/chat-core/platform";
import { SQLiteStorage } from "expo-sqlite/kv-store";

const db = new SQLiteStorage("lqz-team.db");

export const appStorage: KeyValueStorage = {
	getItem: (key) => db.getItemSync(key),
	setItem: (key, value) => db.setItemSync(key, value),
	removeItem: (key) => {
		db.removeItemSync(key);
	},
};

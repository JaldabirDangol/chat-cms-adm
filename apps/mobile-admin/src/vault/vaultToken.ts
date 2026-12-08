/**
 * The vault's unlock token (docs/api/vault-v1.md), in memory only: never written to disk, gone
 * when the app is closed. The vault screen clears it when it closes; the server ends it after
 * 15 minutes anyway.
 */
import { isVaultPin, VAULT_LIMITS } from "@lqz/chat-core/api/vault";

let current: { token: string; expiresAt: number } | null = null;

export function setVaultToken(token: string, expiresAt: string) {
	current = { token, expiresAt: Date.parse(expiresAt) };
}

/** The token, or null when there is none or it has expired. */
export function getVaultToken(now = Date.now()): string | null {
	if (!current || now >= current.expiresAt) return null;
	return current.token;
}

export function clearVaultToken() {
	current = null;
}

/** Why a new PIN can't be saved yet, or null when it can. */
export function newPinProblem(pin: string, again: string): string | null {
	if (!isVaultPin(pin)) {
		return `Use ${VAULT_LIMITS.pinMin} to ${VAULT_LIMITS.pinMax} digits.`;
	}
	if (again !== pin) return "The two PINs don’t match.";
	return null;
}

/** Keeps only digits, at most the longest PIN (a pasted "12 34" becomes "1234"). */
export const digitsOnly = (s: string) =>
	s.replace(/[^0-9]/g, "").slice(0, VAULT_LIMITS.pinMax);

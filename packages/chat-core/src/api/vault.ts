/**
 * The team's hidden notes behind a PIN (docs/api/vault-v1.md). Every call after unlocking
 * sends the vault token in `X-Vault-Token`; a 403 `vault_locked` means "ask for the PIN again".
 */
import { z } from "zod";
import { ApiError, apiFetch, isApiError } from "./client";

export const VAULT_LIMITS = {
	pinMin: 4,
	pinMax: 12,
	title: 100,
	body: 10_000,
	notes: 500,
} as const;

/** The contract's PIN format: 4 to 12 digits. */
export const isVaultPin = (pin: string) =>
	new RegExp(`^[0-9]{${VAULT_LIMITS.pinMin},${VAULT_LIMITS.pinMax}}$`).test(
		pin,
	);

const timestamp = z.string().refine((s) => !Number.isNaN(Date.parse(s)));

export const vaultStatusSchema = z.object({ pinSet: z.boolean() });
export type VaultStatus = z.infer<typeof vaultStatusSchema>;

export const vaultUnlockSchema = z.object({
	token: z.string().min(1),
	expiresAt: timestamp,
});
export type VaultUnlock = z.infer<typeof vaultUnlockSchema>;

export const vaultNoteSchema = z.object({
	id: z.string(),
	title: z.string().min(1).max(VAULT_LIMITS.title),
	body: z.string().max(VAULT_LIMITS.body),
	createdAt: timestamp,
	updatedAt: timestamp,
	updatedBy: z.object({ id: z.string(), name: z.string() }).nullable(),
});
export type VaultNote = z.infer<typeof vaultNoteSchema>;
export type VaultNoteInput = Pick<VaultNote, "title" | "body">;

const notesResponse = z.object({ notes: z.array(vaultNoteSchema) });
const noteResponse = z.object({ note: vaultNoteSchema });

const tokenHeader = (token: string) => ({ "X-Vault-Token": token });

/** The token is missing, expired or from another session: ask for the PIN again. */
export const isVaultLocked = (e: unknown) =>
	isApiError(e) && e.code === "vault_locked";
/** The PIN (or the current PIN, when changing it) was wrong. */
export const isWrongVaultPin = (e: unknown) =>
	isApiError(e) && e.code === "vault_pin";

export function getVaultStatus(signal?: AbortSignal): Promise<VaultStatus> {
	return apiFetch("/api/agent/vault", vaultStatusSchema, { signal });
}

/** Sets the first PIN, or changes it (`currentPin` required then). */
export function setVaultPin(input: {
	pin: string;
	currentPin?: string;
}): Promise<VaultUnlock> {
	return apiFetch("/api/agent/vault/pin", vaultUnlockSchema, {
		method: "POST",
		body: input,
	});
}

export function unlockVault(pin: string): Promise<VaultUnlock> {
	return apiFetch("/api/agent/vault/unlock", vaultUnlockSchema, {
		method: "POST",
		body: { pin },
	});
}

/** Ends the token on the server; failures are ignored (it expires anyway). */
export async function lockVault(token: string): Promise<void> {
	try {
		await apiFetch("/api/agent/vault/lock", undefined, {
			method: "POST",
			headers: tokenHeader(token),
		});
	} catch (e) {
		if (!(e instanceof ApiError)) throw e;
	}
}

export async function listVaultNotes(
	token: string,
	signal?: AbortSignal,
): Promise<VaultNote[]> {
	const { notes } = await apiFetch("/api/agent/vault/notes", notesResponse, {
		signal,
		headers: tokenHeader(token),
	});
	return notes;
}

export async function createVaultNote(
	token: string,
	input: VaultNoteInput,
): Promise<VaultNote> {
	const { note } = await apiFetch("/api/agent/vault/notes", noteResponse, {
		method: "POST",
		body: input,
		headers: tokenHeader(token),
	});
	return note;
}

export async function updateVaultNote(
	token: string,
	id: string,
	input: VaultNoteInput,
): Promise<VaultNote> {
	const { note } = await apiFetch(
		`/api/agent/vault/notes/${encodeURIComponent(id)}`,
		noteResponse,
		{ method: "POST", body: input, headers: tokenHeader(token) },
	);
	return note;
}

export function deleteVaultNote(token: string, id: string): Promise<void> {
	return apiFetch(
		`/api/agent/vault/notes/${encodeURIComponent(id)}/delete`,
		undefined,
		{ method: "POST", headers: tokenHeader(token) },
	);
}

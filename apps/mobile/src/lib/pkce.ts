/**
 * PKCE for the phone's Google sign-in handoff (docs/phases/09-mobile-plan.md §5.2,
 * docs/api/chat-v1.md "Auth endpoints"): the app keeps a random verifier, sends only
 * challenge = base64url(SHA-256(verifier)), and proves itself with the verifier when it
 * exchanges the one-time code. Randomness and hashing are injected (expo-crypto in the
 * app, node crypto in tests), so this file stays pure.
 */

const B64URL =
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** base64url without padding (RFC 4648 §5). */
export function base64url(bytes: Uint8Array): string {
	let out = "";
	for (let i = 0; i < bytes.length; i += 3) {
		const a = bytes[i] ?? 0;
		const b = bytes[i + 1];
		const c = bytes[i + 2];
		const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
		out += B64URL[(n >> 18) & 63];
		out += B64URL[(n >> 12) & 63];
		if (b !== undefined) out += B64URL[(n >> 6) & 63];
		if (c !== undefined) out += B64URL[n & 63];
	}
	return out;
}

/** 43–128 characters of A–Z a–z 0–9 - . _ ~ (RFC 7636 §4.1; the API checks the same). */
export function isValidVerifier(v: string): boolean {
	return /^[A-Za-z0-9\-._~]{43,128}$/.test(v);
}

/** A verifier from 32 random bytes (43 base64url characters, 256 bits). */
export function verifierFromBytes(bytes: Uint8Array): string {
	if (bytes.length < 32) throw new Error("PKCE needs at least 32 random bytes");
	return base64url(bytes);
}

export type Sha256 = (data: Uint8Array) => Promise<ArrayBuffer | Uint8Array>;

/** S256 challenge for a verifier: base64url(SHA-256(ASCII verifier)), 43 characters. */
export async function challengeFor(
	verifier: string,
	sha256: Sha256,
): Promise<string> {
	if (!isValidVerifier(verifier)) throw new Error("Invalid PKCE verifier");
	const ascii = new Uint8Array(verifier.length);
	for (let i = 0; i < verifier.length; i++) ascii[i] = verifier.charCodeAt(i);
	const digest = await sha256(ascii);
	return base64url(
		digest instanceof Uint8Array ? digest : new Uint8Array(digest),
	);
}

export type PkcePair = { verifier: string; challenge: string };

export async function createPkce(
	randomBytes: (n: number) => Uint8Array,
	sha256: Sha256,
): Promise<PkcePair> {
	const verifier = verifierFromBytes(randomBytes(32));
	return { verifier, challenge: await challengeFor(verifier, sha256) };
}

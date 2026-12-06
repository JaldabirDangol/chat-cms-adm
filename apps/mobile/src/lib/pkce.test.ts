import { describe, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import {
	base64url,
	challengeFor,
	createPkce,
	isValidVerifier,
	verifierFromBytes,
} from "./pkce";

const sha256 = async (d: Uint8Array) =>
	new Uint8Array(createHash("sha256").update(d).digest());

describe("base64url", () => {
	test("matches Node's base64url for every padding case", () => {
		for (const n of [0, 1, 2, 3, 4, 5, 31, 32, 33]) {
			const bytes = new Uint8Array(randomBytes(n));
			expect(base64url(bytes)).toBe(Buffer.from(bytes).toString("base64url"));
		}
	});
});

describe("PKCE", () => {
	test("RFC 7636 appendix B example", async () => {
		const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
		expect(await challengeFor(verifier, sha256)).toBe(
			"E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
		);
	});

	test("verifier from 32 bytes: 43 valid characters; fewer bytes refused", () => {
		const v = verifierFromBytes(new Uint8Array(randomBytes(32)));
		expect(v).toHaveLength(43);
		expect(isValidVerifier(v)).toBe(true);
		expect(() => verifierFromBytes(new Uint8Array(16))).toThrow();
	});

	test("verifier rules match the API (43–128 of A–Z a–z 0–9 - . _ ~)", () => {
		expect(isValidVerifier("a".repeat(42))).toBe(false);
		expect(isValidVerifier("a".repeat(43))).toBe(true);
		expect(isValidVerifier("a".repeat(128))).toBe(true);
		expect(isValidVerifier("a".repeat(129))).toBe(false);
		expect(isValidVerifier(`${"a".repeat(42)}+`)).toBe(false);
		expect(isValidVerifier(`${"a".repeat(40)}-._~`)).toBe(true);
	});

	test("createPkce: fresh pair, challenge is 43 characters and hashes the verifier", async () => {
		const rnd = (n: number) => new Uint8Array(randomBytes(n));
		const a = await createPkce(rnd, sha256);
		const b = await createPkce(rnd, sha256);
		expect(a.verifier).not.toBe(b.verifier);
		expect(a.challenge).toHaveLength(43);
		expect(a.challenge).toBe(
			createHash("sha256").update(a.verifier).digest("base64url"),
		);
	});

	test("accepts an ArrayBuffer digest (expo-crypto returns one)", async () => {
		const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
		const asBuffer = async (d: Uint8Array) => {
			const out = await sha256(d);
			return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
		};
		expect(await challengeFor(verifier, asBuffer)).toBe(
			"E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
		);
	});
});

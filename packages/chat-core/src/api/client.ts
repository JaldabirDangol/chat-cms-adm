import type { z } from "zod";
import { apiUrl, getPlatform, isAbortError } from "../platform";
import { errorBodySchema } from "./schemas";

/** Error codes from the API contract, plus client-side ones. */
export type ApiErrorCode =
	| "unauthorized"
	| "forbidden"
	| "not_found"
	| "validation"
	| "bad_request"
	| "rate_limited"
	| "internal"
	/** The API could not be reached (network down, proxy error, API not running). */
	| "network"
	/** The API answered, but not with the shape we expected. */
	| "invalid_response"
	| (string & {});

export class ApiError extends Error {
	readonly status: number;
	readonly code: ApiErrorCode;

	constructor(status: number, code: ApiErrorCode, message: string) {
		super(message);
		this.name = "ApiError";
		this.status = status;
		this.code = code;
	}

	/** True when the API itself is unreachable or broken, not a normal 4xx answer. */
	get isUnavailable(): boolean {
		return (
			this.code === "network" ||
			this.code === "invalid_response" ||
			this.status >= 500
		);
	}
}

export function isApiError(e: unknown): e is ApiError {
	return e instanceof ApiError;
}

type RequestOptions = {
	method?: "GET" | "POST";
	body?: unknown;
	signal?: AbortSignal;
	/** Extra headers, e.g. the vault token (docs/api/vault-v1.md). */
	headers?: Record<string, string>;
};

/**
 * JSON fetch against `/api` (same origin in browsers; the configured API address and
 * bearer header in the apps, see platform.ts). Throws `ApiError` for non-2xx answers
 * (using the `{error:{code,message}}` body when present) and for network failures.
 * Pass a Zod schema to validate the response; omit it for empty (204) responses.
 */
export async function apiFetch<T>(
	path: string,
	schema: z.ZodType<T>,
	options?: RequestOptions,
): Promise<T>;
export async function apiFetch(
	path: string,
	schema?: undefined,
	options?: RequestOptions,
): Promise<void>;
export async function apiFetch<T>(
	path: string,
	schema?: z.ZodType<T>,
	{ method = "GET", body, signal, headers }: RequestOptions = {},
): Promise<T | undefined> {
	const platform = getPlatform();
	let res: Response;
	try {
		res = await fetch(apiUrl(path), {
			method,
			credentials: platform.credentials,
			headers: {
				Accept: "application/json",
				...(body !== undefined ? { "Content-Type": "application/json" } : {}),
				...headers,
				...platform.authHeaders(),
			},
			body: body !== undefined ? JSON.stringify(body) : undefined,
			signal,
		});
	} catch (e) {
		if (isAbortError(e)) throw e;
		throw new ApiError(0, "network", "Could not reach the chat service.");
	}

	if (!res.ok) throw await toApiError(res);
	if (!schema) return undefined;

	let json: unknown;
	try {
		json = await res.json();
	} catch {
		throw new ApiError(res.status, "invalid_response", "Unexpected response.");
	}
	const parsed = schema.safeParse(json);
	if (!parsed.success) {
		throw new ApiError(res.status, "invalid_response", "Unexpected response.");
	}
	return parsed.data;
}

/** GET a file (e.g. a CSV export); errors as in apiFetch. */
export async function apiFetchBlob(
	path: string,
	signal?: AbortSignal,
): Promise<Blob> {
	const platform = getPlatform();
	let res: Response;
	try {
		res = await fetch(apiUrl(path), {
			credentials: platform.credentials,
			headers: platform.authHeaders(),
			signal,
		});
	} catch (e) {
		if (isAbortError(e)) throw e;
		throw new ApiError(0, "network", "Could not reach the chat service.");
	}
	if (!res.ok) throw await toApiError(res);
	return res.blob();
}

async function toApiError(res: Response): Promise<ApiError> {
	const json: unknown = await res.json().catch(() => null);
	const parsed = errorBodySchema.safeParse(json);
	if (parsed.success) {
		return new ApiError(
			res.status,
			parsed.data.error.code,
			parsed.data.error.message,
		);
	}
	// No JSON error body: most likely the dev proxy could not reach the API (502/504).
	const code = res.status >= 500 ? "network" : "bad_request";
	return new ApiError(res.status, code, res.statusText || "Request failed.");
}

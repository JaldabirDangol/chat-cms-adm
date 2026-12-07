import { expect, test } from "bun:test";
import { ApiError } from "./api/client";
import { UNREACHABLE_RETRY_MS, unreachableRetryInterval } from "./queryClient";

const query = (status: string, error: unknown, data?: unknown) => ({
	state: { status, error, data },
});
const network = new ApiError(0, "network", "offline");

test("a query that never loaded keeps trying while the API is unreachable", () => {
	expect(unreachableRetryInterval(query("error", network))).toBe(
		UNREACHABLE_RETRY_MS,
	);
});

test("loading, loaded, refused and unknown errors don't repeat", () => {
	expect(unreachableRetryInterval(query("pending", null))).toBe(false);
	expect(unreachableRetryInterval(query("success", null, []))).toBe(false);
	expect(unreachableRetryInterval(query("error", network, []))).toBe(false);
	expect(
		unreachableRetryInterval(
			query("error", new ApiError(401, "unauthorized", "signed out")),
		),
	).toBe(false);
	expect(unreachableRetryInterval(query("error", new Error("x")))).toBe(false);
});

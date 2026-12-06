/**
 * Public JSON for CMS content (GET /content/*.json, docs/api/cms-v1.md).
 * Loaders already fall back to the last good content; only "unavailable" is an error.
 */
export function cmsJsonResponse(
	result: { status: "ok" } | { status: "unavailable" },
): Response {
	const ok = result.status === "ok";
	return new Response(JSON.stringify(ok ? result : { status: "unavailable" }), {
		status: ok ? 200 : 503,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": ok ? "public, max-age=30" : "no-store",
		},
	});
}

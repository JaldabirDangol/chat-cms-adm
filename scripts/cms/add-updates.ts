#!/usr/bin/env bun
/**
 * Adds a few home-page updates to Mino (content type `update`, docs/api/cms-v1.md).
 * The texts only describe features the product has; edit or delete them in Mino any time.
 * Entries whose title already exists are skipped, so running it twice is safe.
 *
 *   MINO_ADMIN_EMAIL=… MINO_ADMIN_PASSWORD=… bun scripts/cms/add-updates.ts
 *   (MINO_URL default http://127.0.0.1:1338, MINO_SITE default lqz)
 */
const base = (process.env.MINO_URL ?? "http://127.0.0.1:1338").replace(/\/+$/, "");
const site = process.env.MINO_SITE ?? "lqz";
const email = process.env.MINO_ADMIN_EMAIL;
const password = process.env.MINO_ADMIN_PASSWORD;
if (!email || !password) {
	console.error("Set MINO_ADMIN_EMAIL and MINO_ADMIN_PASSWORD.");
	process.exit(1);
}

const updates = [
	{
		title: "Save your payout tag in the chat",
		summary:
			"Add the tag where you want to be paid, with a QR code or screenshot if you like, from your profile or the chat header. You can keep up to five. The team uses them to send your cashout.",
		date: "2026-12-09",
	},
	{
		title: "Turn on notifications in the app",
		summary:
			"Allow notifications in the Android app and replies from the team reach you even when the app is closed.",
		date: "2026-12-08",
	},
	{
		title: "Leave a note for the team",
		summary:
			"Keep your game ID, server or best time to reach you in a note from the chat header. The team sees it next to your conversation.",
		date: "2026-12-07",
	},
];

const jar = new Map<string, string>();
async function admin(path: string, init: RequestInit = {}) {
	const headers = new Headers(init.headers);
	headers.set("Origin", base);
	if (jar.size) headers.set("Cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
	const res = await fetch(`${base}/admin${path}`, { ...init, headers, redirect: "manual" });
	for (const c of res.headers.getSetCookie()) {
		const [pair = ""] = c.split(";");
		const i = pair.indexOf("=");
		jar.set(pair.slice(0, i), pair.slice(i + 1));
	}
	return res;
}
const form = (data: Record<string, string>) => ({
	method: "POST",
	headers: { "Content-Type": "application/x-www-form-urlencoded" },
	body: new URLSearchParams(data),
});

const login = await admin("/login", form({ email, password }));
if (login.status !== 303) throw new Error(`Sign-in failed (${login.status})`);
const csrf = (await (await admin(`/s/${site}/tokens/new`)).text()).match(/name="_csrf" value="([^"]+)"/)?.[1];
if (!csrf) throw new Error(`No CSRF token: does site "${site}" exist?`);

const tokenName = `add-updates ${new Date().toISOString()}`;
const tokenPage = await (
	await admin(`/s/${site}/tokens/new`, form({ _csrf: csrf, name: tokenName, description: "temporary", expiry: "7", type: "full-access" }))
).text();
const token = tokenPage.match(/mino_[A-Za-z0-9_-]{20,}/)?.[0];
if (!token) throw new Error("Could not create a temporary API token");
const api = (path: string, init: RequestInit = {}) =>
	fetch(`${base}/api/${site}/${path}`, {
		...init,
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
	});

try {
	const titles = new Set<string>();
	for (const status of ["published", "draft"]) {
		const res = await api(`updates?status=${status}&pagination[pageSize]=100`);
		for (const u of ((await res.json()).data ?? []) as { title: string }[]) titles.add(u.title);
	}
	for (const data of updates) {
		if (titles.has(data.title)) {
			console.log(`exists, kept: ${data.title}`);
			continue;
		}
		const res = await api("updates?status=published", { method: "POST", body: JSON.stringify({ data }) });
		if (!res.ok) throw new Error(`Adding "${data.title}" failed (${res.status}): ${await res.text()}`);
		console.log(`added: ${data.title}`);
	}
} finally {
	const tokens = await (await admin(`/s/${site}/tokens`)).text();
	const escaped = tokenName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const id = tokens.match(new RegExp(`tokens/(\\d+)"[^>]*>${escaped}<`))?.[1];
	const del = id && (await admin(`/s/${site}/tokens/${id}/delete`, form({ _csrf: csrf })));
	console.log(del && del.status === 303 ? "temporary token deleted" : `DELETE the API token "${tokenName}" in Mino by hand`);
}

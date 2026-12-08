#!/usr/bin/env bun
/**
 * Creates or updates the website's content types in Mino (content-types.json) and fills
 * types that have no content yet with seed.json; on existing single types it fills only
 * fields that are still empty. Never overwrites content that exists.
 * Contract: docs/api/cms-v1.md.
 *
 *   MINO_ADMIN_EMAIL=… MINO_ADMIN_PASSWORD=… bun scripts/cms/setup.ts [--no-seed] [--apks]
 *
 * --apks: also uploads dist/apk/lqz-customer-<version>.apk and lqz-team-<version>.apk
 * (scripts/build-apk.sh) and sets them, with their versions, in App downloads.
 *
 * Optional: MINO_URL (default http://127.0.0.1:1338), MINO_SITE (default lqz).
 * Seeding uses a temporary full-access API token that is deleted at the end.
 * A schema change that would delete data is not applied; the script stops and says so.
 */
import contentTypes from "./content-types.json";
import seed from "./seed.json";

const base = (process.env.MINO_URL ?? "http://127.0.0.1:1338").replace(/\/+$/, "");
const site = process.env.MINO_SITE ?? "lqz";
const email = process.env.MINO_ADMIN_EMAIL;
const password = process.env.MINO_ADMIN_PASSWORD;
const doSeed = !process.argv.includes("--no-seed");
const doApks = process.argv.includes("--apks");
if (!email || !password) {
	console.error("Set MINO_ADMIN_EMAIL and MINO_ADMIN_PASSWORD.");
	process.exit(1);
}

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
const decode = (s: string) => s.replaceAll("&#34;", '"').replaceAll("&quot;", '"');

// 1. Sign in and read the CSRF token.
const login = await admin("/login", form({ email, password }));
if (login.status !== 303) throw new Error(`Sign-in failed (${login.status})`);
const builderHtml = await (await admin(`/s/${site}/tokens/new`)).text();
const csrf = builderHtml.match(/name="_csrf" value="([^"]+)"/)?.[1];
if (!csrf) throw new Error(`No CSRF token — does site "${site}" exist and can this user build?`);

// 2. Content types.
for (const ct of contentTypes) {
	let page = await admin(`/s/${site}/builder/${ct.uid}`);
	if (page.status === 404) {
		const res = await admin(
			`/s/${site}/builder/new`,
			form({
				_csrf: csrf,
				kind: ct.kind,
				displayName: ct.displayName,
				uid: ct.uid,
				pluralName: ct.pluralName,
				description: ct.description ?? "",
				draftPublish: String(ct.draftAndPublish),
			}),
		);
		if (res.status !== 303) throw new Error(`Create ${ct.uid} failed (${res.status})`);
		page = await admin(`/s/${site}/builder/${ct.uid}`);
	}
	const version = Number(decode(await page.text()).match(/"version":(\d+)/)?.[1]);
	if (!version) throw new Error(`Could not read the version of ${ct.uid}`);
	const res = await admin(`/s/${site}/builder/${ct.uid}`, {
		method: "POST",
		headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
		body: JSON.stringify({ contentType: { ...ct, version }, confirm: false }),
	});
	const body = await res.text();
	if (!res.ok || !body.includes('"redirect"')) {
		throw new Error(`Saving ${ct.uid} was not applied (${res.status}): ${body.slice(0, 500)}`);
	}
	console.log(`type ${ct.uid}: ok`);
}

if (!doSeed && !doApks) process.exit(0);

// 3. Seed empty types / upload APKs with a temporary full-access token.
const tokenName = `setup script ${new Date().toISOString()}`;
const tokenPage = await (
	await admin(
		`/s/${site}/tokens/new`,
		form({ _csrf: csrf, name: tokenName, description: "temporary", expiry: "7", type: "full-access" }),
	)
).text();
const token = tokenPage.match(/mino_[A-Za-z0-9_-]{20,}/)?.[0];
if (!token) throw new Error("Could not create a temporary API token");

async function api(path: string, init: RequestInit = {}) {
	const headers = new Headers(init.headers);
	headers.set("Authorization", `Bearer ${token}`);
	headers.set("Content-Type", "application/json");
	return fetch(`${base}/api/${site}/${path}`, { ...init, headers });
}

try {
	if (doSeed) await seedContent();
	if (doApks) await uploadApks();
} finally {
	const tokens = await (await admin(`/s/${site}/tokens`)).text();
	const escaped = tokenName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const id = tokens.match(new RegExp(`tokens/(\\d+)"[^>]*>${escaped}<`))?.[1];
	const del = id && (await admin(`/s/${site}/tokens/${id}/delete`, form({ _csrf: csrf })));
	console.log(del && del.status === 303 ? "temporary token deleted" : `DELETE the API token "${tokenName}" in Mino by hand`);
}

/** App downloads (docs/api/cms-v1.md `app-download`): upload both APKs and link them. */
async function uploadApks() {
	const root = new URL("../../", import.meta.url).pathname;
	const data: Record<string, unknown> = {};
	for (const [app, dir] of [
		["customer", "apps/mobile"],
		["team", "apps/mobile-admin"],
	] as const) {
		const version = (await Bun.file(`${root}${dir}/app.json`).json()).expo.version as string;
		const path = `${root}dist/apk/lqz-${app}-${version}.apk`;
		const file = Bun.file(path);
		if (!(await file.exists())) throw new Error(`${path} not found: run scripts/build-apk.sh ${app}`);
		const body = new FormData();
		body.append("files", file, `lqz-${app}-${version}.apk`);
		const res = await fetch(`${base}/api/${site}/upload`, {
			method: "POST",
			headers: { Authorization: `Bearer ${token}` },
			body,
		});
		if (!res.ok) throw new Error(`Upload of ${app} failed (${res.status}): ${await res.text()}`);
		const [uploaded] = (await res.json()).data as { id: number; mime: string; size: number }[];
		if (uploaded?.mime !== "application/vnd.android.package-archive") {
			throw new Error(`Mino stored the ${app} app as ${uploaded?.mime}: restart Mino so it runs the version that keeps .apk files`);
		}
		console.log(`uploaded ${app} ${version} (${(uploaded.size / 1048576).toFixed(1)} MB)`);
		data[`${app}Apk`] = uploaded.id;
		data[`${app}Version`] = version;
	}
	const res = await api("app-download", { method: "PUT", body: JSON.stringify({ data }) });
	if (!res.ok) throw new Error(`Saving App downloads failed (${res.status}): ${await res.text()}`);
	console.log("content app-download: saved");
}

async function seedContent() {
	for (const [uid, data] of Object.entries(seed.singles)) {
		const current = await api(uid);
		if (current.status !== 404) {
			// Exists: only fill fields that are still empty (e.g. added by a schema change).
			const existing = (await current.json()).data as Record<string, unknown>;
			const missing = Object.fromEntries(
				Object.entries(data).filter(([k]) => existing[k] == null),
			);
			if (Object.keys(missing).length === 0) {
				console.log(`content ${uid}: exists, kept`);
				continue;
			}
			const res = await api(uid, { method: "PUT", body: JSON.stringify({ data: missing }) });
			if (!res.ok) throw new Error(`Fill ${uid} failed: ${await res.text()}`);
			console.log(`content ${uid}: filled ${Object.keys(missing).join(", ")}`);
			continue;
		}
		const res = await api(uid, { method: "PUT", body: JSON.stringify({ data }) });
		if (!res.ok) throw new Error(`Seed ${uid} failed: ${await res.text()}`);
		console.log(`content ${uid}: seeded`);
	}
	for (const [plural, entries] of Object.entries(seed.collections)) {
		const list = await (await api(`${plural}?status=published`)).json();
		const drafts = await (await api(`${plural}?status=draft`)).json();
		if (list.meta.pagination.total + drafts.meta.pagination.total > 0) {
			console.log(`content ${plural}: has entries, kept`);
			continue;
		}
		for (const data of entries) {
			const res = await api(`${plural}?status=published`, {
				method: "POST",
				body: JSON.stringify({ data }),
			});
			if (!res.ok) throw new Error(`Seed ${plural} failed: ${await res.text()}`);
		}
		console.log(`content ${plural}: seeded ${entries.length}`);
	}
}

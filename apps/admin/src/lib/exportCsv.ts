/** CSV files for the Export page (docs/api/export-v1.md). */
import type { Stats, VisitorStats } from "@lqz/chat-core/api/schemas";
import { countryName, deviceName } from "@lqz/chat-core/chat/visitors";

type Cell = string | number | null;

/** A spreadsheet never runs a cell starting with these as a formula once it has a leading '. */
function safe(v: Cell): string {
	if (v === null) return "";
	const s = String(v);
	const guarded = /^[=+\-@\t\r]/.test(s) && typeof v !== "number" ? `'${s}` : s;
	return /[",\r\n]/.test(guarded)
		? `"${guarded.replaceAll('"', '""')}"`
		: guarded;
}

/** UTF-8 byte-order mark (so Excel reads accents), CRLF line ends. */
export function toCsv(rows: Cell[][]): string {
	return `﻿${rows.map((r) => r.map(safe).join(",")).join("\r\n")}\r\n`;
}

const minutes = (s: number | null) =>
	s === null ? null : Math.round(s / 6) / 10;

/** `section,item,value` — every figure on the dashboard. */
export function dashboardRows(s: Stats): Cell[][] {
	const rows: Cell[][] = [["section", "item", "value"]];
	for (const [name, p] of [
		["today", s.today],
		["this week", s.week],
		["this month", s.month],
	] as const) {
		rows.push(
			[name, "customers who wrote", p.customers],
			[name, "customers who wrote (previous period)", p.previousCustomers],
			[name, "new customers", p.newCustomers],
			[name, "messages from customers", p.customerMessages],
			[name, "messages from the team", p.teamMessages],
			[name, "times a customer waited", p.waits],
			[name, "answered", p.answered],
			[
				name,
				"median first reply (minutes)",
				minutes(p.medianFirstReplySeconds),
			],
		);
	}
	rows.push(
		["now", "total customers", s.totalCustomers],
		["now", "conversations waiting", s.waiting.conversations],
		["now", "oldest waiting since", s.waiting.oldestSince],
	);
	for (const d of s.daily) {
		rows.push(
			["day", `${d.date} customers`, d.customers],
			["day", `${d.date} messages`, d.messages],
		);
	}
	s.hourly.forEach((n, h) => {
		rows.push(["hour", `${String(h).padStart(2, "0")}:00`, n]);
	});
	for (const a of s.agents) {
		rows.push(
			["agent this week", `${a.name} messages`, a.messages],
			["agent this week", `${a.name} conversations`, a.conversations],
		);
	}
	return rows;
}

/** `section,item,visitors,views` — everything on the Visitors page for its period. */
export function visitorRows(v: VisitorStats): Cell[][] {
	const rows: Cell[][] = [["section", "item", "visitors", "views"]];
	rows.push(
		["total", `last ${v.days} days`, v.visitors, v.pageViews],
		["total", `previous ${v.days} days`, v.previousVisitors, null],
		["total", "new visitors", v.newVisitors, null],
		["total", "today", v.today.visitors, null],
	);
	for (const d of v.daily) rows.push(["day", d.date, d.visitors, d.pageViews]);
	const slices = [
		["country", v.countries, (n: string | null) => countryName(n, "en")],
		["device", v.devices, deviceName],
		["browser", v.browsers, (n: string | null) => n ?? "unknown"],
		["system", v.systems, (n: string | null) => n ?? "unknown"],
		["source", v.sources, (n: string | null) => n ?? "direct or unknown"],
	] as const;
	for (const [section, list, label] of slices) {
		for (const x of list) rows.push([section, label(x.name), x.visitors, null]);
	}
	for (const p of v.pages) rows.push(["page", p.path, p.visitors, p.views]);
	const t = v.texting;
	rows.push(
		["texting customers", "website", t.web.customers, null],
		["texting customers", "app", t.app.customers, null],
		["texting customers", "both", t.bothCustomers, null],
		["texting messages", "website", t.web.messages, null],
		["texting messages", "app", t.app.messages, null],
		["texting messages", "before this was recorded", t.unknownMessages, null],
	);
	return rows;
}

/** YYYY-MM-DD in the given zone, for file names. */
export function fileDate(now: Date, timeZone: string): string {
	return new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
}

/** Starts a download of blob as name. */
export function saveFile(blob: Blob, name: string): void {
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

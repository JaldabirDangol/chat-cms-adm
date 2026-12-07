import { describe, expect, test } from "bun:test";
import type { Stats, VisitorStats } from "@lqz/chat-core/api/schemas";
import { dashboardRows, fileDate, toCsv, visitorRows } from "./exportCsv";

const period = {
	from: "2026-12-07T00:00:00Z",
	customers: 3,
	previousCustomers: 2,
	newCustomers: 1,
	customerMessages: 10,
	teamMessages: 8,
	waits: 4,
	answered: 4,
	medianFirstReplySeconds: 90,
};

describe("toCsv", () => {
	test("BOM, CRLF, quoting and formula guard", () => {
		expect(
			toCsv([
				["a", 1, null],
				['=cmd|"x"', "-5", -5],
				["line\nbreak", "@x", "ok"],
			]),
		).toBe('﻿a,1,\r\n"\'=cmd|""x""",\'-5,-5\r\n"line\nbreak",\'@x,ok\r\n');
	});
});

test("dashboard rows", () => {
	const stats: Stats = {
		timezone: "Asia/Kathmandu",
		generatedAt: "2026-12-07T06:00:00Z",
		today: period,
		week: period,
		month: { ...period, medianFirstReplySeconds: null },
		totalCustomers: 40,
		waiting: { conversations: 1, oldestSince: "2026-12-07T05:00:00Z" },
		daily: [{ date: "2026-12-07", customers: 3, messages: 10 }],
		hourly: Array.from({ length: 24 }, (_, i) => (i === 9 ? 5 : 0)),
		agents: [
			{ id: "a", name: "Sam", avatarUrl: null, messages: 8, conversations: 3 },
		],
	};
	const rows = dashboardRows(stats);
	expect(rows[0]).toEqual(["section", "item", "value"]);
	expect(rows).toContainEqual(["today", "median first reply (minutes)", 1.5]);
	expect(rows).toContainEqual([
		"this month",
		"median first reply (minutes)",
		null,
	]);
	expect(rows).toContainEqual(["now", "total customers", 40]);
	expect(rows).toContainEqual(["day", "2026-12-07 messages", 10]);
	expect(rows).toContainEqual(["hour", "09:00", 5]);
	expect(rows).toContainEqual(["agent this week", "Sam messages", 8]);
});

test("visitor rows", () => {
	const v: VisitorStats = {
		timezone: "Asia/Kathmandu",
		generatedAt: "2026-12-07T06:00:00Z",
		days: 30,
		from: "2026-11-08T00:00:00Z",
		today: { visitors: 1, previousVisitors: 0 },
		visitors: 2,
		previousVisitors: 0,
		newVisitors: 2,
		pageViews: 9,
		daily: [{ date: "2026-12-07", visitors: 2, pageViews: 9 }],
		countries: [{ name: "NP", visitors: 2 }],
		devices: [{ name: "desktop", visitors: 2 }],
		browsers: [{ name: "Chrome", visitors: 1 }],
		systems: [{ name: "Linux", visitors: 2 }],
		sources: [{ name: null, visitors: 2 }],
		pages: [{ path: "/", visitors: 2, views: 5 }],
		texting: {
			web: { customers: 1, messages: 1 },
			app: { customers: 1, messages: 1 },
			bothCustomers: 0,
			unknownMessages: 33,
		},
	};
	const rows = visitorRows(v);
	expect(rows[0]).toEqual(["section", "item", "visitors", "views"]);
	expect(rows).toContainEqual(["total", "last 30 days", 2, 9]);
	expect(rows).toContainEqual(["country", "Nepal", 2, null]);
	expect(rows).toContainEqual(["device", "Computer", 2, null]);
	expect(rows).toContainEqual(["source", "direct or unknown", 2, null]);
	expect(rows).toContainEqual(["page", "/", 2, 5]);
	expect(rows).toContainEqual([
		"texting messages",
		"before this was recorded",
		33,
		null,
	]);
});

test("file date in the zone", () => {
	expect(fileDate(new Date("2026-12-07T20:00:00Z"), "Asia/Kathmandu")).toBe(
		"2026-12-08",
	);
});

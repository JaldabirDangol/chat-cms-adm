/**
 * Website content for the app (docs/api/cms-v1.md "Public JSON routes"): the web server
 * republishes Mino's content as public JSON, so the app never holds the Mino token. Every
 * text the app shows about the business comes from here; nothing is written in code.
 * Only the fields the app uses are validated (extra fields are ignored, so the website
 * can grow without breaking installed apps).
 */
import { z } from "zod";

const text = z.string();

export const siteSchema = z.object({
	name: text,
	shortName: text,
	tagline: text,
	rules: z.object({
		heading: text,
		lead: text,
		listLabel: text,
		empty: text,
		rulesTab: text,
		gamesTab: text,
		gamesLabel: text,
		gamesEmpty: text,
	}),
	gallery: z.object({ heading: text, lead: text, empty: text }),
	chat: z.object({
		signIn: z.object({ heading: text, text: text }),
		emptyThread: text,
		offline: z.object({ heading: text, text: text }),
	}),
});
export type Site = z.infer<typeof siteSchema>;

export const ruleSchema = z.object({
	id: z.number(),
	title: text,
	paragraphs: z.array(text),
});
export type Rule = z.infer<typeof ruleSchema>;

export const gameSchema = z.object({
	id: z.number(),
	name: text,
	summary: text.nullable(),
	image: z.object({
		url: text,
		width: z.number().nullable(),
		height: z.number().nullable(),
		alt: text,
	}),
});
export type Game = z.infer<typeof gameSchema>;

const siteBody = z.object({ status: z.literal("ok"), site: siteSchema });
const rulesBody = z.object({
	status: z.literal("ok"),
	rules: z.array(ruleSchema),
	updatedAt: text.nullable(),
});
const gamesBody = z.object({
	status: z.literal("ok"),
	games: z.array(gameSchema),
});

export const contentRoutes = {
	site: { path: "/content/site.json", schema: siteBody },
	rules: { path: "/content/rules.json", schema: rulesBody },
	games: { path: "/content/games.json", schema: gamesBody },
} as const;

export type ContentKind = keyof typeof contentRoutes;
export type ContentBody<K extends ContentKind> = z.infer<
	(typeof contentRoutes)[K]["schema"]
>;

/** Content is missing (503 or a body we can't read). Shown as "couldn't be loaded" + retry. */
export class ContentUnavailableError extends Error {
	constructor(readonly reason: "unavailable" | "invalid" | "network") {
		super(
			reason === "network"
				? "Couldn’t reach the website."
				: "This content isn’t available right now.",
		);
		this.name = "ContentUnavailableError";
	}
}

/** Interpret one response (pure, tested): 200 + valid body → data; anything else throws. */
export function parseContent<K extends ContentKind>(
	kind: K,
	status: number,
	json: unknown,
): ContentBody<K> {
	if (status === 503) throw new ContentUnavailableError("unavailable");
	if (status < 200 || status >= 300) {
		throw new ContentUnavailableError("invalid");
	}
	const parsed = contentRoutes[kind].schema.safeParse(json);
	if (!parsed.success) throw new ContentUnavailableError("invalid");
	return parsed.data as ContentBody<K>;
}

/** `${siteUrl}/content/<kind>.json`, fetched without cookies. */
export async function fetchContent<K extends ContentKind>(
	siteUrl: string,
	kind: K,
	init: { signal?: AbortSignal; headers?: Record<string, string> } = {},
): Promise<ContentBody<K>> {
	const url = `${siteUrl.replace(/\/+$/, "")}${contentRoutes[kind].path}`;
	let res: Response;
	try {
		res = await fetch(url, {
			credentials: "omit",
			headers: { Accept: "application/json", ...init.headers },
			signal: init.signal,
		});
	} catch (e) {
		if ((e as { name?: unknown })?.name === "AbortError") throw e;
		throw new ContentUnavailableError("network");
	}
	const json: unknown = await res.json().catch(() => null);
	return parseContent(kind, res.status, json);
}

/** Rule paragraphs keep their line breaks; blank ones are dropped. */
export function ruleParagraphs(rule: Rule): string[] {
	return rule.paragraphs.map((p) => p.trim()).filter((p) => p.length > 0);
}

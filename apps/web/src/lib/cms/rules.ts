/**
 * Rules page content from Mino (collection type `rule`, see docs/api/cms-v1.md).
 * Pure parsing and loading live here so they can be tested without a server;
 * the server function in rules.functions.ts wraps `loadRules`.
 */
import { z } from "zod";
import { type MinoConfig, minoGet } from "./mino";

export type Rule = {
	id: number;
	title: string;
	/** Paragraphs of the rule's details (split on blank lines). */
	paragraphs: string[];
};

export type RulesResult =
	| { status: "ok"; rules: Rule[]; updatedAt: string | null }
	| { status: "unavailable" };

export const ruleEntrySchema = z.object({
	id: z.number(),
	title: z.string(),
	details: z.string().nullable(),
	position: z.number().nullable(),
	updatedAt: z.string(),
});

export const rulesQuery =
	"rules?sort=position:asc&fields=title,details,position,updatedAt&pagination[pageSize]=100";

export function toParagraphs(text: string | null): string[] {
	if (!text) return [];
	return text
		.replace(/\r\n?/g, "\n")
		.split(/\n\s*\n/)
		.map((p) => p.trim())
		.filter((p) => p.length > 0);
}

export function toRulesResult(
	entries: z.infer<typeof ruleEntrySchema>[],
): RulesResult {
	const rules = entries
		.filter((e) => e.title.trim().length > 0)
		.map((e) => ({
			id: e.id,
			title: e.title.trim(),
			paragraphs: toParagraphs(e.details),
		}));
	const updatedAt = entries.reduce<string | null>(
		(latest, e) =>
			latest === null || e.updatedAt > latest ? e.updatedAt : latest,
		null,
	);
	return { status: "ok", rules, updatedAt };
}

/**
 * Loads the rules. When Mino is down or misconfigured, serves the last good
 * result this server saw, otherwise reports "unavailable" (never invents rules).
 */
export function createRulesLoader(
	getConfig: () => MinoConfig | null,
	fetchImpl: typeof fetch = fetch,
	log: (msg: string) => void = (m) => console.warn(m),
) {
	let lastGood: RulesResult | null = null;
	return async function loadRules(): Promise<RulesResult> {
		const cfg = getConfig();
		try {
			if (!cfg) throw new Error("MINO_URL, MINO_SITE or MINO_TOKEN not set");
			const entries = await minoGet(
				cfg,
				rulesQuery,
				z.array(ruleEntrySchema),
				fetchImpl,
			);
			lastGood = toRulesResult(entries);
			return lastGood;
		} catch (err) {
			log(`[cms] rules: ${(err as Error).message}`);
			return lastGood ?? { status: "unavailable" };
		}
	};
}

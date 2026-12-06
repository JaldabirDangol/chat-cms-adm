/**
 * All website copy, from Mino (see docs/api/cms-v1.md). Pure mapping + the loader live
 * here so they can be tested without a server; site.functions.ts wraps `loadSite`.
 * Components read it with `useSite()`; nothing is written in code.
 */
import { z } from "zod";
import { type MinoConfig, minoGet } from "./mino";
import { toParagraphs } from "./rules";

export type Item = { id: number; title: string; summary: string };

export type ContactChannel = { label: string; value: string; href: string };

export type Update = {
	id: number;
	title: string;
	summary: string;
	date: string; // YYYY-MM-DD
	link: string | null;
};

export type SiteContent = {
	name: string;
	shortName: string;
	tagline: string;
	description: string;
	home: {
		hero: {
			eyebrow: string;
			heading: string[];
			text: string;
			primaryCta: string;
			secondaryCta: string;
		};
		intro: { label: string; heading: string; body: string[] };
		steps: { label: string; heading: string; items: Item[] };
		updates: {
			label: string;
			heading: string;
			emptyTitle: string;
			emptyText: string;
			items: Update[];
		};
		closing: { label: string; heading: string; text: string; cta: string };
	};
	about: {
		heading: string;
		lead: string;
		storyLabel: string;
		body: string[];
		valuesLabel: string;
		values: Item[];
		closingHeading: string;
		closingCta: string;
	};
	rules: {
		heading: string;
		lead: string;
		listLabel: string;
		empty: string;
		closingHeading: string;
		closingCta: string;
		rulesTab: string;
		gamesTab: string;
		gamesLabel: string;
		gamesEmpty: string;
	};
	gallery: { heading: string; lead: string; empty: string };
	chat: {
		signIn: { heading: string; text: string };
		emptyThread: string;
		offline: { heading: string; text: string };
		notes: Item[];
		/** Other ways to reach us (footer). Only what the team entered. */
		channels: ContactChannel[];
	};
};

export type SiteResult =
	| { status: "ok"; site: SiteContent }
	| { status: "unavailable" };

const str = z.string();
const optStr = z.string().nullable();

export const schemas = {
	siteInfo: z.object({
		name: str,
		shortName: str,
		tagline: str,
		description: str,
	}),
	homePage: z.object({
		heroEyebrow: str,
		heroHeading: str,
		heroText: str,
		heroPrimaryCta: str,
		heroSecondaryCta: str,
		introLabel: str,
		introHeading: str,
		introBody: str,
		stepsLabel: str,
		stepsHeading: str,
		updatesLabel: str,
		updatesHeading: str,
		updatesEmptyTitle: str,
		updatesEmptyText: str,
		closingLabel: str,
		closingHeading: str,
		closingText: optStr,
		closingCta: str,
	}),
	aboutPage: z.object({
		heading: str,
		lead: str,
		storyLabel: str,
		body: str,
		valuesLabel: str,
		closingHeading: str,
		closingCta: str,
	}),
	rulesPage: z.object({
		heading: str,
		lead: str,
		listLabel: str,
		empty: str,
		closingHeading: str,
		closingCta: str,
		rulesTab: str,
		gamesTab: str,
		gamesLabel: str,
		gamesEmpty: str,
	}),
	galleryPage: z.object({ heading: str, lead: str, empty: str }),
	chatPage: z.object({
		signInHeading: str,
		signInText: str,
		emptyThread: str,
		offlineHeading: str,
		offlineText: str,
	}),
	items: z.array(z.object({ id: z.number(), title: str, summary: str })),
	updates: z.array(
		z.object({
			id: z.number(),
			title: str,
			summary: str,
			date: str,
			link: optStr,
		}),
	),
	channels: z.array(z.object({ label: str, value: str, href: str })),
};

type Raw = {
	siteInfo: z.infer<typeof schemas.siteInfo>;
	homePage: z.infer<typeof schemas.homePage>;
	aboutPage: z.infer<typeof schemas.aboutPage>;
	rulesPage: z.infer<typeof schemas.rulesPage>;
	galleryPage: z.infer<typeof schemas.galleryPage>;
	chatPage: z.infer<typeof schemas.chatPage>;
	steps: z.infer<typeof schemas.items>;
	values: z.infer<typeof schemas.items>;
	chatNotes: z.infer<typeof schemas.items>;
	updates: z.infer<typeof schemas.updates>;
	channels: z.infer<typeof schemas.channels>;
};

const lines = (s: string) =>
	s
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean);

const cleanItems = (items: Item[]) =>
	items
		.map((i) => ({
			id: i.id,
			title: i.title.trim(),
			summary: i.summary.trim(),
		}))
		.filter((i) => i.title.length > 0);

/** Only links a browser should follow from our site; anything else is dropped. */
export function safeHref(
	href: string,
	allow: readonly string[],
): string | null {
	try {
		const url = new URL(href.trim());
		return allow.includes(url.protocol) && !url.username && !url.password
			? url.href
			: null;
	} catch {
		return null;
	}
}

export function toSiteContent(raw: Raw): SiteContent {
	const { siteInfo: s, homePage: h, aboutPage: a, rulesPage: r } = raw;
	return {
		name: s.name,
		shortName: s.shortName,
		tagline: s.tagline,
		description: s.description,
		home: {
			hero: {
				eyebrow: h.heroEyebrow,
				heading: lines(h.heroHeading),
				text: h.heroText,
				primaryCta: h.heroPrimaryCta,
				secondaryCta: h.heroSecondaryCta,
			},
			intro: {
				label: h.introLabel,
				heading: h.introHeading,
				body: toParagraphs(h.introBody),
			},
			steps: {
				label: h.stepsLabel,
				heading: h.stepsHeading,
				items: cleanItems(raw.steps),
			},
			updates: {
				label: h.updatesLabel,
				heading: h.updatesHeading,
				emptyTitle: h.updatesEmptyTitle,
				emptyText: h.updatesEmptyText,
				items: raw.updates
					.filter((u) => u.title.trim().length > 0)
					.map((u) => ({
						id: u.id,
						title: u.title.trim(),
						summary: u.summary.trim(),
						date: u.date,
						link: u.link ? safeHref(u.link, ["https:", "http:"]) : null,
					})),
			},
			closing: {
				label: h.closingLabel,
				heading: h.closingHeading,
				text: h.closingText ?? "",
				cta: h.closingCta,
			},
		},
		about: {
			heading: a.heading,
			lead: a.lead,
			storyLabel: a.storyLabel,
			body: toParagraphs(a.body),
			valuesLabel: a.valuesLabel,
			values: cleanItems(raw.values),
			closingHeading: a.closingHeading,
			closingCta: a.closingCta,
		},
		rules: { ...r },
		gallery: { ...raw.galleryPage },
		chat: {
			signIn: {
				heading: raw.chatPage.signInHeading,
				text: raw.chatPage.signInText,
			},
			emptyThread: raw.chatPage.emptyThread,
			offline: {
				heading: raw.chatPage.offlineHeading,
				text: raw.chatPage.offlineText,
			},
			notes: cleanItems(raw.chatNotes),
			channels: raw.channels.flatMap((c) => {
				const href = safeHref(c.href, ["https:", "http:", "mailto:", "tel:"]);
				return href ? [{ label: c.label, value: c.value, href }] : [];
			}),
		},
	};
}

const byPosition = "sort=position:asc&pagination[pageSize]=100";

/** Fetches every type in parallel; any failure fails the whole load. */
export async function fetchSiteContent(
	cfg: MinoConfig,
	fetchImpl: typeof fetch = fetch,
): Promise<SiteContent> {
	const get = <T>(path: string, schema: z.ZodType<T>) =>
		minoGet(cfg, path, schema, fetchImpl);
	const [
		siteInfo,
		homePage,
		aboutPage,
		rulesPage,
		galleryPage,
		chatPage,
		steps,
		values,
		chatNotes,
		updates,
		channels,
	] = await Promise.all([
		get("site-info", schemas.siteInfo),
		get("home-page", schemas.homePage),
		get("about-page", schemas.aboutPage),
		get("rules-page", schemas.rulesPage),
		get("gallery-page", schemas.galleryPage),
		get("chat-page", schemas.chatPage),
		get(`steps?${byPosition}`, schemas.items),
		get(`values?${byPosition}`, schemas.items),
		get(`chat-notes?${byPosition}`, schemas.items),
		get("updates?sort=date:desc&pagination[pageSize]=6", schemas.updates),
		get(`contact-channels?${byPosition}`, schemas.channels),
	]);
	return toSiteContent({
		siteInfo,
		homePage,
		aboutPage,
		rulesPage,
		galleryPage,
		chatPage,
		steps,
		values,
		chatNotes,
		updates,
		channels,
	});
}

/**
 * Cached loader: reuses content for `ttlMs`, shares one request between concurrent
 * callers, and when Mino fails serves the last good content (or "unavailable").
 */
export function createSiteLoader(
	getConfig: () => MinoConfig | null,
	{
		fetchImpl = fetch,
		ttlMs = 30_000,
		now = Date.now,
		log = (m: string) => console.warn(m),
	}: {
		fetchImpl?: typeof fetch;
		ttlMs?: number;
		now?: () => number;
		log?: (msg: string) => void;
	} = {},
) {
	let lastGood: { site: SiteContent; at: number } | null = null;
	let inFlight: Promise<SiteResult> | null = null;

	return function loadSite(): Promise<SiteResult> {
		if (lastGood && now() - lastGood.at < ttlMs) {
			return Promise.resolve({ status: "ok", site: lastGood.site });
		}
		inFlight ??= (async (): Promise<SiteResult> => {
			try {
				const cfg = getConfig();
				if (!cfg) throw new Error("MINO_URL, MINO_SITE or MINO_TOKEN not set");
				const site = await fetchSiteContent(cfg, fetchImpl);
				lastGood = { site, at: now() };
				return { status: "ok", site };
			} catch (err) {
				log(`[cms] site content: ${(err as Error).message}`);
				return lastGood
					? { status: "ok", site: lastGood.site }
					: { status: "unavailable" };
			} finally {
				inFlight = null;
			}
		})();
		return inFlight;
	};
}

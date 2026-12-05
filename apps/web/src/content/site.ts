/**
 * Site content.
 *
 * DRAFT: written by us as starting copy until the Mino content model is decided.
 * Everything here moves to Mino in a later step; components only read these types,
 * so swapping the source does not touch the UI.
 *
 * Rules: no invented statistics, reviews, prices or contact details.
 * Leave a field empty (null / []) rather than make it up — the UI handles empty states.
 */

export type Offering = {
	title: string;
	summary: string;
};

export type ContactChannel = {
	label: string;
	value: string;
	href: string;
};

export type Update = {
	title: string;
	summary: string;
	publishedAt: string; // ISO date
	href?: string;
};

export type SiteContent = {
	name: string;
	shortName: string;
	tagline: string;
	description: string;
	hero: { eyebrow: string; heading: string[]; text: string };
	intro: { heading: string; body: string[] };
	offerings: Offering[];
	updates: Update[];
	about: { heading: string; lead: string; body: string[]; values: Offering[] };
	/** Gallery page copy; the photos and category names come from the team (admin). */
	gallery: { heading: string; lead: string; empty: string };
	chat: {
		label: string;
		heading: string;
		text: string;
		notes: Offering[];
		signIn: { heading: string; text: string };
		emptyThread: string;
		offline: { heading: string; text: string };
		/** Other ways to reach us, shown in the footer. Never invent these. */
		channels: ContactChannel[];
	};
};

export const site: SiteContent = {
	name: "Lucy Queen Zone",
	shortName: "LQZ",
	tagline: "Game top-ups and support, one chat away.",
	description:
		"Lucy Queen Zone handles game top-ups and player support through one simple chat. Sign in with Google and message a real person on our team.",

	hero: {
		eyebrow: "Game top-ups",
		heading: ["Top up your game,", "one chat away."],
		text: "Tell us your game and what you need, and a real person on the Lucy Queen Zone team takes it from there — in one chat thread you can come back to anytime.",
	},

	intro: {
		heading: "Top-ups the way you would ask a friend.",
		body: [
			"No complicated checkout. You message us, we confirm the details with you, and you follow every step in the same conversation.",
			"Something did not arrive? Reply in the same thread — your order and the whole conversation are right there, for you and for us.",
		],
	},

	offerings: [
		{
			title: "Sign in with Google",
			summary: "No new password to remember. One tap and you are in.",
		},
		{
			title: "Tell us what you need",
			summary: "Your game, your player ID and the top-up you want.",
		},
		{
			title: "Confirm with a real person",
			summary: "Our team checks the details with you right in the chat.",
		},
		{
			title: "Get topped up",
			summary:
				"Follow it in the thread. If anything goes wrong, you are already talking to us.",
		},
	],

	// Filled from Mino once publishing is set up. Empty on purpose.
	updates: [],

	about: {
		heading: "About the zone",
		lead: "Lucy Queen Zone is a game top-up service built on one idea: when a player needs something, a real person should answer.",
		body: [
			"Top-ups should be quick and clear, and when something goes wrong you should not have to chase anyone. So orders, questions and fixes all happen in one ongoing conversation.",
			"We are growing step by step. As the zone grows, this page will grow with it.",
		],
		values: [
			{
				title: "Players first",
				summary:
					"Decisions start with what makes getting help easier for the people playing.",
			},
			{
				title: "Straight answers",
				summary:
					"No runaround. If we can help, we will; if we cannot, we will say so.",
			},
			{
				title: "One conversation",
				summary:
					"Your history stays in one place, so you never start from zero.",
			},
		],
	},

	gallery: {
		heading: "Gallery",
		lead: "Photos from the Lucy Queen Zone team.",
		empty: "Photos appear here as soon as the team adds them.",
	},

	chat: {
		label: "Support chat",
		heading: "Talk to the team.",
		text: "Message us for a top-up or any question. A real person from the Lucy Queen Zone team replies in the same thread.",
		notes: [
			{
				title: "One ongoing thread",
				summary:
					"Everything you send and every reply stays in one conversation.",
			},
			{
				title: "Real people",
				summary: "Replies come from our support team, not a bot.",
			},
			{
				title: "Any device",
				summary: "Sign in anywhere and pick up where you left off.",
			},
		],
		signIn: {
			heading: "Sign in to start chatting",
			text: "We use your Google account so your conversation stays with you. No new password needed.",
		},
		emptyThread:
			"Say hi — tell us your game and what you need, and our team will reply here.",
		offline: {
			heading: "Chat is offline right now",
			text: "We can’t reach the chat service at the moment. Check your connection and try again in a minute.",
		},
		// Add real channels here (email, phone, socials). Never invent them.
		channels: [],
	},
};

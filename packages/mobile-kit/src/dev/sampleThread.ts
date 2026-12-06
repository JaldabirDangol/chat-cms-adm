/**
 * DEVELOPMENT SAMPLE DATA — not real conversations, people or business information.
 *
 * One short thread both apps render in their dev preview screens (step 7 of
 * docs/phases/09-mobile-plan.md), so the shared thread can be checked on a device before
 * sign-in exists. Names say "Sample"; text describes the preview itself. Never shown in a
 * signed-in app.
 */
import type { Message } from "@lqz/chat-core/api/schemas";
import type { ThreadMessage } from "@lqz/chat-core/chat/outbox";
import { seenMessageId } from "@lqz/chat-core/chat/receipts";

type Role = Message["sender"]["role"];

export const SAMPLE_CUSTOMER = {
	id: "sample-customer",
	name: "Sample customer",
	avatarUrl: null,
	role: "customer" as Role,
};
export const SAMPLE_AGENT = {
	id: "sample-agent",
	name: "Sample agent",
	avatarUrl: null,
	role: "agent" as Role,
};
export const SAMPLE_CONVERSATION_ID = "sample-conversation";

export type SamplePerspective = "customer" | "team";

export type SampleThread = {
	messages: ThreadMessage[];
	/** The viewer's user id. */
	myId: string;
	/** Which side is "ours" for this perspective. */
	isOurs: (m: Message) => boolean;
	/** Our newest message the other side has read. */
	seenId: string | null;
	/** Who is shown typing on the other side. */
	typing: string[];
};

type Sender = typeof SAMPLE_CUSTOMER | typeof SAMPLE_AGENT;

function at(now: Date, minutesAgo: number): string {
	return new Date(now.getTime() - minutesAgo * 60_000).toISOString();
}

function message(
	id: string,
	sender: Sender,
	createdAt: string,
	body: string,
	extra: Partial<ThreadMessage> = {},
): ThreadMessage {
	return {
		id,
		conversationId: SAMPLE_CONVERSATION_ID,
		clientId: null,
		sender,
		body,
		attachments: [],
		createdAt,
		...extra,
	};
}

/**
 * The sample thread, relative to `now` so day separators show "Yesterday" and "Today".
 * `perspective` decides which side is on the right: the customer app sees the team on
 * the left, the team app sees the customer on the left.
 */
export function sampleThread(
	now: Date,
	perspective: SamplePerspective = "customer",
): SampleThread {
	const C = SAMPLE_CUSTOMER;
	const A = SAMPLE_AGENT;
	const me = perspective === "customer" ? C : A;
	const day = 24 * 60;
	const messages: ThreadMessage[] = [
		message("s1", C, at(now, day + 30), "Hi! This is a sample conversation."),
		message(
			"s2",
			C,
			at(now, day + 29),
			"It shows how the thread groups messages from one person.",
		),
		message(
			"s3",
			A,
			at(now, day + 20),
			"And this is the other side of the thread. Messages more than five minutes apart start a new group.",
		),
		message(
			"s4",
			C,
			at(now, 42),
			"A file attachment shows as a card with its name and size:",
			{
				attachments: [
					{
						id: "sample-file",
						kind: "file",
						name: "sample-file.pdf",
						contentType: "application/pdf",
						size: 182_000,
						width: null,
						height: null,
						url: "/api/attachments/sample-file",
					},
				],
			},
		),
		message(
			"s5",
			A,
			at(now, 12),
			"Long messages wrap inside the bubble and keep their line breaks.\n\nLike this second paragraph.",
		),
		message("s6", C, at(now, 3), "This one has been read by the other side."),
		message("local-1", me, at(now, 1), "This one failed to send.", {
			clientId: "local-1",
			local: { status: "failed", attempts: 0, error: "No connection" },
		}),
	];
	const ours =
		perspective === "customer"
			? (m: Message) => m.sender.id === C.id
			: (m: Message) => m.sender.role !== "customer";
	// Read markers: the team has read up to s6, the customer up to s5. "Seen" follows the
	// same rule as the web (chat-core receipts).
	const confirmed = messages.filter((m) => !m.local);
	const otherSideRead = perspective === "customer" ? "s6" : "s5";
	return {
		messages,
		myId: me.id,
		isOurs: ours,
		seenId: seenMessageId(confirmed, ours, otherSideRead),
		typing: [],
	};
}

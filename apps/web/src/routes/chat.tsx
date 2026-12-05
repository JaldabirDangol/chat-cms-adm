import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { ChatShell } from "#/components/chat/ChatShell";
import {
	ChatNotice,
	ChatOffline,
	ChatSkeleton,
} from "#/components/chat/ChatStates";
import { ChatThread } from "#/components/chat/ChatThread";
import { SignInPanel } from "#/components/chat/SignInPanel";
import { pad } from "#/components/nav";
import { SectionLabel } from "#/components/ui";
import { site } from "#/content/site";
import { isApiError } from "#/lib/api/client";
import { logout } from "#/lib/api/endpoints";
import type { User } from "#/lib/api/schemas";
import {
	authConfigQuery,
	chatKeys,
	conversationQuery,
	meQuery,
} from "#/lib/chat/queries";
import { CHAT_TITLE } from "#/lib/chat/unread";

const searchSchema = z.object({
	auth_error: z.coerce.string().optional().catch(undefined),
});

export const Route = createFileRoute("/chat")({
	validateSearch: searchSchema,
	head: () => ({ meta: [{ title: CHAT_TITLE }] }),
	component: ChatPage,
});

function ChatPage() {
	const { chat } = site;
	return (
		<section className="md:border-b md:border-line">
			<div className="mx-auto max-w-7xl md:px-8 md:py-12 lg:grid lg:grid-cols-12 lg:gap-10">
				<aside className="hidden lg:col-span-4 lg:flex lg:flex-col lg:pt-2">
					<div className="enter">
						<SectionLabel index="03">{chat.label}</SectionLabel>
						<h2 className="mt-6 font-display text-[clamp(2rem,3.4vw,3rem)] leading-[1] font-semibold tracking-[-0.03em] text-balance">
							{chat.heading}
						</h2>
						<p className="mt-5 max-w-sm leading-relaxed text-ink-2 text-pretty">
							{chat.text}
						</p>
					</div>
					<ol className="enter mt-10 border-t border-line [animation-delay:100ms]">
						{chat.notes.map((n, i) => (
							<li
								key={n.title}
								className="grid grid-cols-[2.5rem_1fr] gap-x-3 border-b border-line py-5"
							>
								<span className="font-mono text-xs text-accent">
									{pad(i + 1)}
								</span>
								<div>
									<p className="font-display text-lg font-medium tracking-tight">
										{n.title}
									</p>
									<p className="mt-1 text-sm leading-relaxed text-ink-2">
										{n.summary}
									</p>
								</div>
							</li>
						))}
					</ol>
				</aside>
				<div className="lg:col-span-8">
					<h1 className="sr-only">Chat with Lucy Queen Zone support</h1>
					<ChatShell>
						<ChatGate />
					</ChatShell>
				</div>
			</div>
		</section>
	);
}

/**
 * Decides what the panel shows. Everything here runs in the browser only:
 * queries don't execute during SSR (the API cookie isn't forwarded there), so
 * the server renders the skeleton and the client takes over.
 */
function ChatGate() {
	const search = Route.useSearch();
	const navigate = useNavigate();
	const qc = useQueryClient();
	const me = useQuery(meQuery);
	const config = useQuery({ ...authConfigQuery, enabled: me.data === null });

	const signOut = useMutation({
		mutationFn: logout,
		onSettled: () => {
			qc.removeQueries({ queryKey: chatKeys.all });
			qc.setQueryData(chatKeys.me, null);
		},
	});

	const retry = () => {
		void me.refetch();
		if (me.data === null) void config.refetch();
	};

	if (me.isPending) return <ChatSkeleton />;

	if (me.isError && me.data === undefined) {
		return <ChatOffline onRetry={retry} retrying={me.isFetching} />;
	}

	const user = me.data;
	if (!user) {
		if (config.isPending) return <ChatSkeleton />;
		if (config.isError || (!config.data.google && !config.data.devLogin)) {
			return (
				<ChatOffline
					onRetry={retry}
					retrying={config.isFetching || me.isFetching}
				/>
			);
		}
		return (
			<SignInPanel
				config={config.data}
				authError={search.auth_error === "1"}
				onSignedIn={() => {
					if (search.auth_error) {
						void navigate({ to: "/chat", search: {}, replace: true });
					}
				}}
			/>
		);
	}

	return (
		<SignedIn
			user={user}
			onSignOut={() => signOut.mutate()}
			signingOut={signOut.isPending}
		/>
	);
}

function SignedIn({
	user,
	onSignOut,
	signingOut,
}: {
	user: User;
	onSignOut: () => void;
	signingOut: boolean;
}) {
	const conversation = useQuery({
		...conversationQuery(user.id),
		enabled: user.role === "customer",
	});

	if (user.role === "agent") {
		return (
			<ChatNotice
				tone="neutral"
				tag="Agent account"
				heading="You’re signed in as an agent."
				text="This chat is for customers. The agent inbox arrives in a later update — until then, sign in with a customer account to try the chat."
				action={{ label: "Sign out", onClick: onSignOut, busy: signingOut }}
			/>
		);
	}
	if (conversation.isPending) return <ChatSkeleton />;
	if (conversation.isError) {
		const e = conversation.error;
		if (isApiError(e) && !e.isUnavailable) {
			return (
				<ChatNotice
					tone="error"
					tag={`Error ${e.status}`}
					heading="We couldn’t open your conversation."
					text={e.message}
					action={{
						label: "Try again",
						onClick: () => void conversation.refetch(),
						busy: conversation.isFetching,
					}}
					secondary={{ label: "Sign out", onClick: onSignOut }}
				/>
			);
		}
		return (
			<ChatOffline
				onRetry={() => void conversation.refetch()}
				retrying={conversation.isFetching}
			/>
		);
	}

	return (
		<ChatThread
			key={user.id}
			user={user}
			conversationId={conversation.data.id}
			onSignOut={onSignOut}
			signingOut={signingOut}
		/>
	);
}

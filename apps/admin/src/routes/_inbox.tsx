import { logout } from "@lqz/chat-core/api/endpoints";
import { inboxViewSchema } from "@lqz/chat-core/api/schemas";
import {
	authConfigQuery,
	chatKeys,
	meQuery,
} from "@lqz/chat-core/chat/queries";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import {
	CustomerScreen,
	OfflineScreen,
	ShellSkeleton,
	SignInScreen,
} from "#/components/AuthScreens";
import { InboxLayout } from "#/components/InboxLayout";
import { InboxProvider } from "#/components/InboxProvider";
import { inboxKeys } from "#/lib/inboxQueries";

const searchSchema = z.object({
	view: inboxViewSchema.default("all").catch("all"),
	auth_error: z.coerce.string().optional().catch(undefined),
});

export const Route = createFileRoute("/_inbox")({
	validateSearch: searchSchema,
	component: InboxGate,
});

/**
 * Who is signed in decides the screen. Client-only data: the session cookie
 * isn't forwarded during SSR, so the server renders the skeleton.
 */
function InboxGate() {
	const search = Route.useSearch();
	const navigate = useNavigate();
	const qc = useQueryClient();
	const me = useQuery(meQuery);
	const config = useQuery({ ...authConfigQuery, enabled: me.data === null });

	const signOut = useMutation({
		mutationFn: logout,
		onSettled: () => {
			qc.removeQueries({ queryKey: inboxKeys.all });
			qc.setQueryData(chatKeys.me, null);
		},
	});

	const retry = () => {
		void me.refetch();
		if (me.data === null) void config.refetch();
	};

	if (me.isPending) return <ShellSkeleton />;
	if (me.isError && me.data === undefined) {
		return <OfflineScreen onRetry={retry} retrying={me.isFetching} />;
	}
	const user = me.data;
	if (!user) {
		if (config.isPending) return <ShellSkeleton />;
		if (config.isError) {
			return (
				<OfflineScreen
					onRetry={retry}
					retrying={config.isFetching || me.isFetching}
				/>
			);
		}
		return (
			<SignInScreen
				config={config.data}
				authError={search.auth_error === "1"}
				onSignedIn={() => {
					if (search.auth_error) {
						void navigate({ to: "/", search: { view: "all" }, replace: true });
					}
				}}
			/>
		);
	}
	if (user.role !== "agent") {
		return (
			<CustomerScreen
				user={user}
				onSignOut={() => signOut.mutate()}
				signingOut={signOut.isPending}
			/>
		);
	}
	return (
		<InboxProvider key={user.id} user={user}>
			<InboxLayout
				onSignOut={() => signOut.mutate()}
				signingOut={signOut.isPending}
			/>
		</InboxProvider>
	);
}

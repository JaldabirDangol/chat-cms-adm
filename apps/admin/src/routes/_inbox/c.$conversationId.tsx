import { createFileRoute } from "@tanstack/react-router";
import { ConversationView } from "#/components/ConversationView";

export const Route = createFileRoute("/_inbox/c/$conversationId")({
	component: ConversationRoute,
});

function ConversationRoute() {
	const { conversationId } = Route.useParams();
	// Remount per conversation: fresh scroll position, read state and composer.
	return (
		<ConversationView key={conversationId} conversationId={conversationId} />
	);
}

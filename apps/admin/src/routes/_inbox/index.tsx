import { createFileRoute } from "@tanstack/react-router";
import { NoConversation } from "#/components/NoConversation";

export const Route = createFileRoute("/_inbox/")({
	component: NoConversation,
});

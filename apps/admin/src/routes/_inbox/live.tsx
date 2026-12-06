import { createFileRoute } from "@tanstack/react-router";
import { LiveWins } from "#/components/LiveWins";

export const Route = createFileRoute("/_inbox/live")({
	component: LiveWins,
});

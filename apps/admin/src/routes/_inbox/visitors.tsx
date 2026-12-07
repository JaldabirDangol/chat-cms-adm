import { createFileRoute } from "@tanstack/react-router";
import { Visitors } from "#/components/Visitors";

export const Route = createFileRoute("/_inbox/visitors")({
	component: Visitors,
});

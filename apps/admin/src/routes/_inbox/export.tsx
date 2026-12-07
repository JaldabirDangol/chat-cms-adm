import { createFileRoute } from "@tanstack/react-router";
import { Export } from "#/components/Export";

export const Route = createFileRoute("/_inbox/export")({
	component: Export,
});

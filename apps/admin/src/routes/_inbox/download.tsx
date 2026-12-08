import { createFileRoute } from "@tanstack/react-router";
import { AppDownloads } from "#/components/AppDownloads";

export const Route = createFileRoute("/_inbox/download")({
	component: AppDownloads,
});

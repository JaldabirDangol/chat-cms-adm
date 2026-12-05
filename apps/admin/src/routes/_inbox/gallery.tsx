import { createFileRoute } from "@tanstack/react-router";
import { GalleryManager } from "#/components/GalleryManager";

export const Route = createFileRoute("/_inbox/gallery")({
	component: GalleryManager,
});

/**
 * Gallery manager rules (docs/api/gallery-v1.md, plan §8.3b), pure and tested with bun:
 * category order, the upload list with per-photo progress, and audience texts. The picker
 * and the requests live in src/gallery.
 */
import type { GalleryPhoto } from "@lqz/chat-core/api/schemas";

/** Most photos picked at once (the API allows 120 uploads per 10 minutes). */
export const MAX_PICK = 20;

/** The ids with `id` moved one place; the same array when it can't move. */
export function moveId(
	ids: readonly string[],
	id: string,
	by: -1 | 1,
): readonly string[] {
	const from = ids.indexOf(id);
	const to = from + by;
	if (from < 0 || to < 0 || to >= ids.length) return ids;
	const next = [...ids];
	next.splice(from, 1);
	next.splice(to, 0, id);
	return next;
}

export type Upload = {
	key: string;
	/** Where it goes, fixed when picked (switching category doesn't redirect it). */
	categoryId: string;
	uri: string;
	name: string;
	status: "waiting" | "uploading" | "error";
	progress: number;
	error: string | null;
	/** Refused before uploading (empty, too large): Retry can't help. */
	final: boolean;
};

export type UploadEvent =
	| { type: "added"; uploads: Upload[] }
	| { type: "started"; key: string }
	| { type: "progress"; key: string; progress: number }
	| { type: "failed"; key: string; error: string }
	| { type: "retry"; key: string }
	/** Uploaded (it is in the gallery now) or dismissed by the agent. */
	| { type: "removed"; key: string };

export function uploadsReducer(
	list: readonly Upload[],
	event: UploadEvent,
): readonly Upload[] {
	const patch = (key: string, p: Partial<Upload>) =>
		list.map((u) => (u.key === key ? { ...u, ...p } : u));
	switch (event.type) {
		case "added":
			return [...list, ...event.uploads];
		case "started":
			return patch(event.key, {
				status: "uploading",
				progress: 0,
				error: null,
			});
		case "progress":
			return patch(event.key, {
				progress: Math.min(1, Math.max(0, event.progress)),
			});
		case "failed":
			return patch(event.key, { status: "error", error: event.error });
		case "retry":
			return list.map((u) =>
				u.key === event.key && u.status === "error" && !u.final
					? { ...u, status: "waiting", progress: 0, error: null }
					: u,
			);
		case "removed":
			return list.filter((u) => u.key !== event.key);
	}
}

/** The photo to upload next: one at a time, in the order picked. */
export function nextUpload(list: readonly Upload[]): Upload | null {
	if (list.some((u) => u.status === "uploading")) return null;
	return list.find((u) => u.status === "waiting") ?? null;
}

/** Line above the upload strip, or null when there is nothing to say. */
export function uploadStatus(list: readonly Upload[]): string | null {
	const failed = list.filter((u) => u.status === "error").length;
	const busy = list.length - failed;
	const parts = [
		busy > 0 ? `Uploading ${busy} ${busy === 1 ? "photo" : "photos"}…` : null,
		failed > 0 ? `${failed} not uploaded` : null,
	].filter(Boolean);
	return parts.length > 0 ? parts.join(" · ") : null;
}

/** "Everyone" or "N customers" (same texts as the web inbox). */
export function audienceLabel(
	photo: Pick<GalleryPhoto, "audience" | "viewers">,
): string {
	if (photo.audience === "all") return "Everyone";
	const n = photo.viewers?.length ?? 0;
	return n === 1 ? "1 customer" : `${n} customers`;
}

/**
 * Rules for files picked in the composer (docs/api/attachments-v1.md): what may be picked,
 * how photos are prepared before upload (plan §6.3: large photos are resized; HEIC becomes
 * JPEG, which the API accepts), and the tray of files waiting to be sent. Pure; the picker,
 * image manipulator and upload live in src/chat/useAttachments.ts.
 */
import {
	type Attachment,
	MAX_ATTACHMENTS,
	MAX_UPLOAD_BYTES,
} from "@lqz/chat-core/api/schemas";

/** Longest side of a photo after preparation (plenty for a chat, far below 10 MB). */
export const MAX_PHOTO_SIDE = 2048;

/** Document types the API accepts (sniffed server-side; .docx/.xlsx are zip files). */
export const DOCUMENT_TYPES = [
	"application/pdf",
	"text/plain",
	"application/zip",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

/** A reason to refuse a file before uploading it, or null (same text as the website). */
export function precheckFile(size: number | null | undefined): string | null {
	if (size === 0) return "This file is empty.";
	if (size != null && size > MAX_UPLOAD_BYTES) {
		return `Files can be up to ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`;
	}
	return null;
}

export type PhotoPlan =
	| { action: "keep" }
	| {
			action: "render";
			format: "jpeg" | "png";
			/** Resize so the longest side is MAX_PHOTO_SIDE (null = keep the size). */
			resize: { width: number } | { height: number } | null;
	  };

/** Resize target for the longest side, or null when the photo is small enough. */
export function resizeFor(
	width: number,
	height: number,
	max = MAX_PHOTO_SIDE,
): { width: number } | { height: number } | null {
	if (!(width > 0 && height > 0) || Math.max(width, height) <= max) return null;
	return width >= height ? { width: max } : { height: max };
}

/**
 * How to prepare a picked photo: GIFs are sent as they are (animation); PNGs stay PNG
 * (transparency); JPEG and WebP are re-encoded only to shrink them; anything else
 * (HEIC/HEIF, unknown) is converted to JPEG.
 */
export function photoPlan(
	mimeType: string | null | undefined,
	width: number,
	height: number,
): PhotoPlan {
	const type = (mimeType ?? "").toLowerCase();
	const resize = resizeFor(width, height);
	if (type === "image/gif") return { action: "keep" };
	if (type === "image/png") {
		return resize
			? { action: "render", format: "png", resize }
			: { action: "keep" };
	}
	if (type === "image/jpeg" || type === "image/jpg" || type === "image/webp") {
		return resize
			? { action: "render", format: "jpeg", resize }
			: { action: "keep" };
	}
	return { action: "render", format: "jpeg", resize };
}

/** File name with the extension of the uploaded format ("IMG_1.HEIC" → "IMG_1.jpg"). */
export function uploadName(
	name: string | null | undefined,
	format: "jpeg" | "png" | null,
	fallback = "photo",
): string {
	const base = (name ?? "").split(/[\\/]/).pop()?.trim() || fallback;
	if (!format) return base;
	const ext = format === "png" ? "png" : "jpg";
	const stem = base.replace(/\.[A-Za-z0-9]{1,5}$/, "") || fallback;
	return `${stem}.${ext}`;
}

/** MIME type of an uploaded file from its plan (the API sniffs the bytes anyway). */
export function uploadType(
	original: string | null | undefined,
	format: "jpeg" | "png" | null,
	fallback = "application/octet-stream",
): string {
	if (format === "png") return "image/png";
	if (format === "jpeg") return "image/jpeg";
	return original || fallback;
}

// --- The tray of files for the next message ---------------------------------

export type DraftFile = {
	key: string;
	name: string;
	size: number | null;
	isImage: boolean;
	/** Local file to upload (and to preview images from). */
	uri: string;
	type: string;
	status: "preparing" | "uploading" | "ready" | "error";
	progress: number;
	attachment: Attachment | null;
	error: string | null;
};

/** Add picked files, keeping at most MAX_ATTACHMENTS; returns a notice when some didn't fit. */
export function addToTray(
	files: readonly DraftFile[],
	incoming: readonly DraftFile[],
	max = MAX_ATTACHMENTS,
): { files: DraftFile[]; added: DraftFile[]; notice: string | null } {
	const room = Math.max(0, max - files.length);
	const added = incoming.slice(0, room);
	return {
		files: [...files, ...added],
		added,
		notice:
			incoming.length > room
				? `You can send up to ${max} files at once.`
				: null,
	};
}

export type TraySummary = {
	/** Something still uploads, or failed: the composer can't send yet. */
	blocked: boolean;
	ready: Attachment[];
	/** Line under the composer, or null. */
	status: string | null;
};

export function traySummary(files: readonly DraftFile[]): TraySummary {
	const busy = files.filter(
		(f) => f.status === "uploading" || f.status === "preparing",
	).length;
	const failed = files.filter((f) => f.status === "error").length;
	const ready = files.flatMap((f) => (f.attachment ? [f.attachment] : []));
	let status: string | null = null;
	if (busy > 0)
		status = busy === 1 ? "Uploading 1 file…" : `Uploading ${busy} files…`;
	else if (failed > 0)
		status =
			failed === 1
				? "1 file couldn’t be uploaded. Retry or remove it."
				: `${failed} files couldn’t be uploaded. Retry or remove them.`;
	return { blocked: busy > 0 || failed > 0, ready, status };
}

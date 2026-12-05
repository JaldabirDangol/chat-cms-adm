import { MAX_UPLOAD_BYTES } from "@lqz/chat-core/api/schemas";

/** "2.4 MB", "830 KB", "12 B". */
export function formatBytes(n: number): string {
	if (n < 1024) return `${n} B`;
	if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
	const mb = n / (1024 * 1024);
	return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** A reason to refuse a file before uploading it, or null. */
export function precheckFile(file: { size: number }): string | null {
	if (file.size === 0) return "This file is empty.";
	if (file.size > MAX_UPLOAD_BYTES)
		return `Files can be up to ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`;
	return null;
}

/** Name for a pasted file without one ("image.png" from the clipboard). */
export function fileName(file: { name?: string; type: string }): string {
	if (file.name) return file.name;
	const ext = file.type.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "bin";
	return `pasted.${ext}`;
}

/** Display size for an inline image, capped to a box and keeping the ratio. */
export function fitImage(
	width: number | null,
	height: number | null,
	max = 240,
): { width: number; height: number } | null {
	if (!width || !height) return null;
	const scale = Math.min(1, max / Math.max(width, height));
	return {
		width: Math.max(1, Math.round(width * scale)),
		height: Math.max(1, Math.round(height * scale)),
	};
}

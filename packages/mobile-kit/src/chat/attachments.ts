/**
 * Attachment display helpers. `formatBytes` and `fitImage` mirror
 * packages/chat-ui/src/attachments.ts (web-only package); see the step 7 notes about
 * moving both into chat-core.
 */
import type { Attachment } from "@lqz/chat-core/api/schemas";
import { apiUrl, getPlatform } from "@lqz/chat-core/platform";

/** "2.4 MB", "830 KB", "12 B". */
export function formatBytes(n: number): string {
	if (n < 1024) return `${n} B`;
	if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
	const mb = n / (1024 * 1024);
	return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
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

/**
 * Image source for a private attachment: the API address plus the bearer header
 * (attachments are authorized like every other request, docs/api/chat-v1.md).
 */
export function attachmentSource(a: Pick<Attachment, "url">): {
	uri: string;
	headers: Record<string, string>;
} {
	return { uri: apiUrl(a.url), headers: getPlatform().authHeaders() };
}

/**
 * Image source for a profile picture: Google's absolute URL as is, an uploaded picture
 * (`/api/avatars/{id}`, docs/api/profile-v1.md) from the API with the bearer header.
 */
export function avatarSource(uri: string): {
	uri: string;
	headers?: Record<string, string>;
} {
	return uri.startsWith("/") ? attachmentSource({ url: uri }) : { uri };
}

/** A file name that is safe on disk: no folders or control characters, extension kept. */
export function safeFileName(name: string): string {
	const clean = name
		// biome-ignore lint/suspicious/noControlCharactersInRegex: that is what is removed
		.replace(/[\u0000-\u001f\u007f/\\:*?"<>|%#]+/g, "_")
		.replace(/^[.\s]+|\s+$/g, "");
	if (clean.length <= 80) return clean || "file";
	const ext = /\.[A-Za-z0-9]{1,8}$/.exec(clean)?.[0] ?? "";
	return clean.slice(0, 80 - ext.length) + ext;
}

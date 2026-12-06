import {
	type GalleryLink,
	isWebUrl,
	MAX_GALLERY_LINK_TEXT,
	MAX_GALLERY_LINK_URL,
} from "@lqz/chat-core/api/schemas";

/**
 * Turns the two link fields of the gallery editor into a link to save:
 * `null` when both are blank, an error message when the pair is not valid.
 * A bare address ("example.com/shop") gets https:// in front.
 */
export function parseLinkDraft(
	text: string,
	url: string,
): { link: GalleryLink | null } | { error: string } {
	const t = text.trim();
	let u = url.trim();
	if (!t && !u) return { link: null };
	if (!t) return { error: "Add the text customers see for this link." };
	if (!u) return { error: "Add where the link goes." };
	if (/[\r\n]/.test(t)) return { error: "Link text must be one line." };
	if (t.length > MAX_GALLERY_LINK_TEXT)
		return {
			error: `Link text can be up to ${MAX_GALLERY_LINK_TEXT} characters.`,
		};
	if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = `https://${u}`;
	if (u.length > MAX_GALLERY_LINK_URL || /\s/.test(u) || !isWebUrl(u))
		return { error: "Enter a full web address, like https://example.com." };
	return { link: { text: t, url: u } };
}

/** Same link (or both none)? */
export function sameLink(a: GalleryLink | null, b: GalleryLink | null) {
	return a?.text === b?.text && a?.url === b?.url;
}

/**
 * Profile pictures are prepared in the browser (docs/api/profile-v1.md): a
 * centred square, resized to AVATAR_PX, so the API stores a small file and
 * needs no image library.
 */
export const AVATAR_PX = 256;

/** The centred square to cut from a w × h image. */
export function squareCrop(w: number, h: number) {
	const side = Math.min(w, h);
	return {
		sx: Math.floor((w - side) / 2),
		sy: Math.floor((h - side) / 2),
		side,
	};
}

export class AvatarImageError extends Error {}

/** Crop and resize an image file to a WebP (or JPEG where WebP can't be made). */
export async function prepareAvatar(file: Blob): Promise<Blob> {
	if (!file.type.startsWith("image/")) {
		throw new AvatarImageError("Choose a photo: JPEG, PNG, GIF or WebP.");
	}
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(file);
	} catch {
		throw new AvatarImageError(
			"This picture can’t be opened here. Try a JPEG or PNG.",
		);
	}
	const { sx, sy, side } = squareCrop(bitmap.width, bitmap.height);
	const size = Math.min(AVATAR_PX, side);
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new AvatarImageError("This browser can’t prepare pictures.");
	ctx.imageSmoothingQuality = "high";
	ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
	bitmap.close();
	const encode = (type: string) =>
		new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.88));
	const webp = await encode("image/webp");
	const out = webp?.type === "image/webp" ? webp : await encode("image/jpeg");
	if (!out) throw new AvatarImageError("This picture couldn’t be prepared.");
	return out;
}

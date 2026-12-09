/**
 * Payout tag images (QR code or screenshot) are shrunk in the browser so the
 * upload stays well under the API's 2 MB cap. Unlike profile pictures they are
 * not cropped: the whole image must stay readable (docs/api/cashout-v1.md).
 */
export const PAYOUT_IMAGE_MAX_PX = 1280;

/** Size that fits w × h inside max × max, never enlarging. */
export function fitWithin(w: number, h: number, max = PAYOUT_IMAGE_MAX_PX) {
	const scale = Math.min(1, max / Math.max(w, h));
	return {
		width: Math.max(1, Math.round(w * scale)),
		height: Math.max(1, Math.round(h * scale)),
	};
}

export class PayoutImageError extends Error {}

export async function preparePayoutImage(file: Blob): Promise<Blob> {
	if (!file.type.startsWith("image/")) {
		throw new PayoutImageError("Choose an image: JPEG, PNG, GIF or WebP.");
	}
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(file);
	} catch {
		throw new PayoutImageError(
			"This image can’t be opened here. Try a JPEG or PNG.",
		);
	}
	const { width, height } = fitWithin(bitmap.width, bitmap.height);
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new PayoutImageError("This browser can’t prepare images.");
	ctx.imageSmoothingQuality = "high";
	ctx.drawImage(bitmap, 0, 0, width, height);
	bitmap.close();
	const encode = (type: string) =>
		new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
	const webp = await encode("image/webp");
	const out = webp?.type === "image/webp" ? webp : await encode("image/jpeg");
	if (!out) throw new PayoutImageError("This image couldn’t be prepared.");
	return out;
}

import { describe, expect, test } from "bun:test";
import { AvatarImageError, prepareAvatar, squareCrop } from "./avatarImage";

describe("squareCrop", () => {
	test("landscape keeps the middle", () => {
		expect(squareCrop(400, 200)).toEqual({ sx: 100, sy: 0, side: 200 });
	});
	test("portrait keeps the middle", () => {
		expect(squareCrop(300, 501)).toEqual({ sx: 0, sy: 100, side: 300 });
	});
	test("square is untouched", () => {
		expect(squareCrop(64, 64)).toEqual({ sx: 0, sy: 0, side: 64 });
	});
});

test("prepareAvatar refuses non-images before decoding", async () => {
	await expect(
		prepareAvatar(new Blob(["x"], { type: "application/pdf" })),
	).rejects.toBeInstanceOf(AvatarImageError);
});

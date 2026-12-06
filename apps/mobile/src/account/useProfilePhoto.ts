/**
 * Change or remove the profile picture (docs/api/profile-v1.md). Like the website, the
 * phone prepares the picture: the user crops a square in the picker, then it is resized to
 * 256 × 256 JPEG before upload (the API caps it at 2 MB and strips metadata).
 */
import { isApiError } from "@lqz/chat-core/api/client";
import { removeAvatar, uploadAvatar } from "@lqz/chat-core/api/endpoints";
import type { User } from "@lqz/chat-core/api/schemas";
import { useMutation } from "@tanstack/react-query";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";

const SIZE = 256;

export function useProfilePhoto(onUser: (user: User) => void) {
	const [problem, setProblem] = useState<string | null>(null);
	const upload = useMutation({
		mutationFn: async (uri: string) => {
			const ctx = ImageManipulator.manipulate(uri);
			ctx.resize({ width: SIZE, height: SIZE });
			const image = await ctx.renderAsync();
			const out = await image.saveAsync({
				format: SaveFormat.JPEG,
				compress: 0.85,
			});
			return uploadAvatar(
				{ uri: out.uri, name: "avatar.jpg", type: "image/jpeg" },
				"avatar.jpg",
			);
		},
		onSuccess: onUser,
		onError: (e) =>
			setProblem(
				isApiError(e) && !e.isUnavailable
					? e.message
					: "Couldn’t change your picture. Try again.",
			),
	});
	const remove = useMutation({
		mutationFn: removeAvatar,
		onSuccess: onUser,
		onError: () => setProblem("Couldn’t remove your picture. Try again."),
	});

	const choose = async () => {
		setProblem(null);
		try {
			const res = await ImagePicker.launchImageLibraryAsync({
				mediaTypes: ["images"],
				allowsEditing: true,
				aspect: [1, 1],
				quality: 1,
				exif: false,
			});
			if (res.canceled || !res.assets[0]) return;
			upload.mutate(res.assets[0].uri);
		} catch {
			setProblem("Couldn’t open your photos. Please try again.");
		}
	};

	return {
		choose,
		remove: () => {
			setProblem(null);
			remove.mutate();
		},
		busy: upload.isPending || remove.isPending,
		problem,
	};
}

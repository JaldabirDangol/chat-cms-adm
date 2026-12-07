/**
 * Photos from the phone into a gallery category: several at once, uploaded one after the
 * other with progress per photo (plan §8.3b). Photos are prepared like chat photos (large
 * ones resized, HEIC → JPEG). Rules in src/lib/gallery.ts.
 */
import { uploadGalleryPhoto } from "@lqz/chat-core/api/endpoints";
import { isAbortError } from "@lqz/chat-core/platform";
import { useHaptics } from "@lqz/mobile-kit";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { type Prepared, preparePhoto } from "../chat/useAttachments";
import { precheckFile, uploadName } from "../lib/attachments";
import { errorText } from "../lib/errors";
import {
	MAX_PICK,
	nextUpload,
	type Upload,
	uploadsReducer,
} from "../lib/gallery";

let seq = 0;

export function useGalleryUploads(onUploaded: () => void) {
	const [uploads, dispatch] = useReducer(uploadsReducer, []);
	const [notice, setNotice] = useState<string | null>(null);
	const haptics = useHaptics();
	const preparers = useRef(new Map<string, () => Promise<Prepared>>());
	const aborts = useRef(new Map<string, AbortController>());
	const uploaded = useRef(onUploaded);
	uploaded.current = onUploaded;
	const latest = useRef(uploads);
	latest.current = uploads;

	const next = nextUpload(uploads);
	useEffect(() => {
		if (!next) return;
		const { key, categoryId } = next;
		const prepare = preparers.current.get(key);
		if (!prepare) return;
		const ctrl = new AbortController();
		aborts.current.set(key, ctrl);
		dispatch({ type: "started", key });
		void (async () => {
			try {
				const file = await prepare().catch(() => null);
				if (ctrl.signal.aborted) return;
				if (!file) {
					haptics.play("error");
					dispatch({
						type: "failed",
						key,
						error: "This photo couldn’t be prepared.",
					});
					return;
				}
				await uploadGalleryPhoto(categoryId, file, file.name, {
					signal: ctrl.signal,
					onProgress: (progress) =>
						dispatch({ type: "progress", key, progress }),
				});
				preparers.current.delete(key);
				if (latest.current.every((u) => u.key === key)) haptics.play("success");
				dispatch({ type: "removed", key });
				uploaded.current();
			} catch (e) {
				if (isAbortError(e)) return;
				haptics.play("error");
				dispatch({ type: "failed", key, error: errorText(e) });
			} finally {
				aborts.current.delete(key);
			}
		})();
	}, [next, haptics]);

	useEffect(
		() => () => {
			for (const c of aborts.current.values()) c.abort();
		},
		[],
	);

	const pick = useCallback(async (categoryId: string) => {
		setNotice(null);
		try {
			const result = await ImagePicker.launchImageLibraryAsync({
				mediaTypes: ["images"],
				allowsMultipleSelection: true,
				selectionLimit: MAX_PICK,
				quality: 1,
				exif: false,
			});
			if (result.canceled) return;
			const added = result.assets.slice(0, MAX_PICK).map((a): Upload => {
				const key = `g${++seq}`;
				const problem = precheckFile(a.fileSize);
				preparers.current.set(key, () => preparePhoto(a));
				return {
					key,
					categoryId,
					uri: a.uri,
					name: uploadName(a.fileName, null, "photo.jpg"),
					status: problem ? "error" : "waiting",
					progress: 0,
					error: problem,
					final: problem !== null,
				};
			});
			dispatch({ type: "added", uploads: added });
		} catch {
			setNotice("Couldn’t open your photos. Please try again.");
		}
	}, []);

	const remove = useCallback((key: string) => {
		aborts.current.get(key)?.abort();
		preparers.current.delete(key);
		dispatch({ type: "removed", key });
	}, []);
	const retry = useCallback(
		(key: string) => dispatch({ type: "retry", key }),
		[],
	);

	return { uploads, notice, pick, remove, retry };
}

/**
 * Files for the next message (mirrors chat-ui's useAttachmentDraft): photos from the
 * library or camera and documents are prepared (large photos resized, HEIC → JPEG), then
 * upload at once with progress, so sending is instant; the message then carries only the
 * uploaded ids (docs/api/attachments-v1.md), which the outbox stores.
 */
import { isApiError } from "@lqz/chat-core/api/client";
import { uploadAttachment } from "@lqz/chat-core/api/endpoints";
import { isAbortError } from "@lqz/chat-core/platform";
import { useHaptics } from "@lqz/mobile-kit";
import * as DocumentPicker from "expo-document-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	addToTray,
	DOCUMENT_TYPES,
	type DraftFile,
	photoPlan,
	precheckFile,
	traySummary,
	uploadName,
	uploadType,
} from "../lib/attachments";

let seq = 0;
const nextKey = () => `f${++seq}`;

export type Prepared = { uri: string; name: string; type: string };

export async function preparePhoto(
	asset: ImagePicker.ImagePickerAsset,
): Promise<Prepared> {
	const plan = photoPlan(asset.mimeType, asset.width, asset.height);
	if (plan.action === "keep") {
		return {
			uri: asset.uri,
			name: uploadName(asset.fileName, null, "photo.jpg"),
			type: uploadType(asset.mimeType, null, "image/jpeg"),
		};
	}
	const ctx = ImageManipulator.manipulate(asset.uri);
	if (plan.resize) ctx.resize(plan.resize);
	const image = await ctx.renderAsync();
	const out = await image.saveAsync({
		format: plan.format === "png" ? SaveFormat.PNG : SaveFormat.JPEG,
		compress: 0.85,
	});
	return {
		uri: out.uri,
		name: uploadName(asset.fileName, plan.format),
		type: uploadType(asset.mimeType, plan.format),
	};
}

export type AttachSource = "library" | "camera" | "files";

export function useAttachments() {
	const [files, setFiles] = useState<DraftFile[]>([]);
	const [notice, setNotice] = useState<string | null>(null);
	const filesRef = useRef(files);
	filesRef.current = files;
	const aborts = useRef(new Map<string, AbortController>());
	/** Photos not prepared yet (resize / convert); kept so Retry prepares again. */
	const preparers = useRef(new Map<string, () => Promise<Prepared>>());
	const haptics = useHaptics();

	const patch = useCallback((key: string, p: Partial<DraftFile>) => {
		setFiles((fs) => fs.map((f) => (f.key === key ? { ...f, ...p } : f)));
	}, []);

	const upload = useCallback(
		(d: DraftFile) => {
			const ctrl = new AbortController();
			aborts.current.set(d.key, ctrl);
			patch(d.key, { status: "uploading", progress: 0, error: null });
			uploadAttachment({ uri: d.uri, name: d.name, type: d.type }, d.name, {
				signal: ctrl.signal,
				onProgress: (progress) => patch(d.key, { progress }),
			})
				.then((attachment) => {
					patch(d.key, { status: "ready", progress: 1, attachment });
					const rest = filesRef.current.filter((f) => f.key !== d.key);
					if (rest.every((f) => f.status === "ready")) haptics.play("success");
				})
				.catch((e: unknown) => {
					if (isAbortError(e)) return;
					haptics.play("error");
					patch(d.key, {
						status: "error",
						error: isApiError(e) && e.message ? e.message : "Upload failed.",
					});
				})
				.finally(() => aborts.current.delete(d.key));
		},
		[patch, haptics],
	);

	/** Prepare (photos, once) then upload. */
	const start = useCallback(
		(d: DraftFile) => {
			const prepare = preparers.current.get(d.key);
			if (!prepare) {
				upload(d);
				return;
			}
			patch(d.key, { status: "preparing", error: null });
			prepare()
				.then((p) => {
					preparers.current.delete(d.key);
					patch(d.key, p);
					if (filesRef.current.some((f) => f.key === d.key)) {
						upload({ ...d, ...p });
					}
				})
				.catch(() => {
					haptics.play("error");
					patch(d.key, {
						status: "error",
						error: "This photo couldn’t be prepared.",
					});
				});
		},
		[patch, upload, haptics],
	);

	/** Put drafts in the tray (respecting the limit), then prepare + upload each. */
	const addDrafts = useCallback(
		(incoming: { draft: DraftFile; prepare?: () => Promise<Prepared> }[]) => {
			if (incoming.length === 0) return;
			const result = addToTray(
				filesRef.current,
				incoming.map((i) => i.draft),
			);
			filesRef.current = result.files;
			setFiles(result.files);
			setNotice(result.notice);
			for (const added of result.added) {
				const prepare = incoming.find(
					(i) => i.draft.key === added.key,
				)?.prepare;
				if (prepare) preparers.current.set(added.key, prepare);
				if (added.status !== "error") start(added);
			}
		},
		[start],
	);

	const pick = useCallback(
		async (source: AttachSource) => {
			setNotice(null);
			try {
				if (source === "files") {
					const res = await DocumentPicker.getDocumentAsync({
						type: DOCUMENT_TYPES,
						multiple: true,
						copyToCacheDirectory: true,
					});
					if (res.canceled) return;
					addDrafts(
						res.assets.map((a) => {
							const problem = precheckFile(a.size);
							return {
								draft: {
									key: nextKey(),
									name: uploadName(a.name, null, "file"),
									size: a.size ?? null,
									isImage: (a.mimeType ?? "").startsWith("image/"),
									uri: a.uri,
									type: uploadType(a.mimeType, null),
									status: problem ? "error" : "uploading",
									progress: 0,
									attachment: null,
									error: problem,
								},
							};
						}),
					);
					return;
				}
				let result: ImagePicker.ImagePickerResult;
				if (source === "camera") {
					const perm = await ImagePicker.requestCameraPermissionsAsync();
					if (!perm.granted) {
						setNotice(
							"Camera access is off. You can allow it in your phone’s settings.",
						);
						return;
					}
					result = await ImagePicker.launchCameraAsync({
						mediaTypes: ["images"],
						quality: 0.9,
						exif: false,
					});
				} else {
					result = await ImagePicker.launchImageLibraryAsync({
						mediaTypes: ["images"],
						allowsMultipleSelection: true,
						selectionLimit: Math.max(1, 10 - filesRef.current.length),
						quality: 1,
						exif: false,
					});
				}
				if (result.canceled) return;
				addDrafts(
					result.assets.map((a) => {
						const problem = precheckFile(a.fileSize);
						return {
							draft: {
								key: nextKey(),
								name: uploadName(a.fileName, null, "photo.jpg"),
								size: a.fileSize ?? null,
								isImage: true,
								uri: a.uri,
								type: uploadType(a.mimeType, null, "image/jpeg"),
								status: problem ? "error" : "preparing",
								progress: 0,
								attachment: null,
								error: problem,
							},
							prepare: () => preparePhoto(a),
						};
					}),
				);
			} catch {
				setNotice("Couldn’t open the picker. Please try again.");
			}
		},
		[addDrafts],
	);

	const remove = useCallback((key: string) => {
		aborts.current.get(key)?.abort();
		preparers.current.delete(key);
		setFiles((fs) => fs.filter((f) => f.key !== key));
		setNotice(null);
	}, []);

	const retry = useCallback(
		(key: string) => {
			const f = filesRef.current.find((x) => x.key === key);
			if (!f || precheckFile(f.size) || f.status !== "error") return;
			start(f);
		},
		[start],
	);

	/** After a send: forget the files (the message shows the uploaded copies). */
	const clear = useCallback(() => {
		preparers.current.clear();
		setFiles([]);
		setNotice(null);
	}, []);

	useEffect(
		() => () => {
			for (const c of aborts.current.values()) c.abort();
		},
		[],
	);

	return { files, notice, pick, remove, retry, clear, ...traySummary(files) };
}

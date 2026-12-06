import { isApiError } from "@lqz/chat-core/api/client";
import { uploadAttachment } from "@lqz/chat-core/api/endpoints";
import { type Attachment, MAX_ATTACHMENTS } from "@lqz/chat-core/api/schemas";
import { useCallback, useEffect, useRef, useState } from "react";
import { fileName, formatBytes, precheckFile } from "./attachments";
import { FileIcon, RotateIcon, XIcon } from "./icons";

export type DraftFile = {
	key: string;
	name: string;
	size: number;
	isImage: boolean;
	/** Object URL of the local file, for image thumbnails. */
	preview: string | null;
	status: "uploading" | "ready" | "error";
	progress: number;
	attachment: Attachment | null;
	error: string | null;
	file: File;
};

let seq = 0;

/**
 * Files picked for the next message. Each one uploads as soon as it is added
 * (so sending is instant); the message then only carries the uploaded ids.
 */
export function useAttachmentDraft() {
	const [files, setFiles] = useState<DraftFile[]>([]);
	const [notice, setNotice] = useState<string | null>(null);
	const aborts = useRef(new Map<string, AbortController>());
	const filesRef = useRef(files);
	filesRef.current = files;

	const patch = useCallback((key: string, p: Partial<DraftFile>) => {
		setFiles((fs) => fs.map((f) => (f.key === key ? { ...f, ...p } : f)));
	}, []);

	const start = useCallback(
		(d: DraftFile) => {
			const ctrl = new AbortController();
			aborts.current.set(d.key, ctrl);
			uploadAttachment(d.file, d.name, {
				signal: ctrl.signal,
				onProgress: (progress) => patch(d.key, { progress }),
			})
				.then((attachment) =>
					patch(d.key, { status: "ready", progress: 1, attachment }),
				)
				.catch((e: unknown) => {
					if (e instanceof DOMException && e.name === "AbortError") return;
					patch(d.key, {
						status: "error",
						error: isApiError(e) && e.message ? e.message : "Upload failed.",
					});
				})
				.finally(() => aborts.current.delete(d.key));
		},
		[patch],
	);

	const add = useCallback(
		(list: Iterable<File>) => {
			const incoming = [...list];
			if (incoming.length === 0) return;
			const room = MAX_ATTACHMENTS - filesRef.current.length;
			setNotice(
				incoming.length > room
					? `You can send up to ${MAX_ATTACHMENTS} files at once.`
					: null,
			);
			const next: DraftFile[] = incoming
				.slice(0, Math.max(0, room))
				.map((file) => {
					const problem = precheckFile(file);
					const isImage = file.type.startsWith("image/");
					return {
						key: `f${++seq}`,
						name: fileName(file),
						size: file.size,
						isImage,
						preview: isImage ? URL.createObjectURL(file) : null,
						status: problem ? "error" : "uploading",
						progress: 0,
						attachment: null,
						error: problem,
						file,
					};
				});
			setFiles((fs) => [...fs, ...next]);
			for (const d of next) if (d.status === "uploading") start(d);
		},
		[start],
	);

	const remove = useCallback((key: string) => {
		aborts.current.get(key)?.abort();
		setFiles((fs) => {
			const f = fs.find((x) => x.key === key);
			if (f?.preview) URL.revokeObjectURL(f.preview);
			return fs.filter((x) => x.key !== key);
		});
		setNotice(null);
	}, []);

	const retry = useCallback(
		(key: string) => {
			const f = filesRef.current.find((x) => x.key === key);
			if (!f || precheckFile(f.file)) return;
			const d = {
				...f,
				status: "uploading" as const,
				progress: 0,
				error: null,
			};
			patch(key, d);
			start(d);
		},
		[patch, start],
	);

	/** After a send: forget the files (the message shows the uploaded copies). */
	const clear = useCallback(() => {
		for (const f of filesRef.current) {
			if (f.preview) URL.revokeObjectURL(f.preview);
		}
		setFiles([]);
		setNotice(null);
	}, []);

	useEffect(
		() => () => {
			for (const c of aborts.current.values()) c.abort();
			for (const f of filesRef.current) {
				if (f.preview) URL.revokeObjectURL(f.preview);
			}
		},
		[],
	);

	const uploading = files.some((f) => f.status === "uploading");
	const failed = files.some((f) => f.status === "error");
	const ready = files.flatMap((f) => (f.attachment ? [f.attachment] : []));

	return { files, notice, add, remove, retry, clear, uploading, failed, ready };
}

/** The files waiting to be sent, above the composer input. */
export function AttachmentTray({
	files,
	onRemove,
	onRetry,
}: {
	files: readonly DraftFile[];
	onRemove: (key: string) => void;
	onRetry: (key: string) => void;
}) {
	if (files.length === 0) return null;
	return (
		<ul
			aria-label="Files to send"
			className="mb-2 flex gap-2 overflow-x-auto pb-1"
		>
			{files.map((f) => (
				<li
					key={f.key}
					className={`relative flex h-16 shrink-0 items-center gap-2.5 overflow-hidden rounded-lg border bg-surface ${f.status === "error" ? "border-error/60" : "border-line-strong"} ${f.isImage && f.preview ? "w-16" : "max-w-56 pr-9 pl-2.5"}`}
					title={f.error ?? `${f.name} · ${formatBytes(f.size)}`}
				>
					{f.isImage && f.preview ? (
						<img
							src={f.preview}
							alt={f.name}
							className={`size-full object-cover ${f.status === "uploading" ? "opacity-60" : ""}`}
						/>
					) : (
						<>
							<span className="grid size-9 shrink-0 place-items-center rounded-md bg-bg-2 text-ink-2">
								<FileIcon className="size-[18px]" />
							</span>
							<span className="min-w-0">
								<span className="block truncate text-[0.8125rem] text-ink">
									{f.name}
								</span>
								<span
									className={`block tabular-nums text-[0.6875rem] ${f.status === "error" ? "text-error" : "text-ink-2"}`}
								>
									{f.status === "error"
										? "Failed"
										: f.status === "uploading"
											? `${Math.round(f.progress * 100)}%`
											: formatBytes(f.size)}
								</span>
							</span>
						</>
					)}
					{f.status === "uploading" && (
						<span
							role="progressbar"
							aria-label={`Uploading ${f.name}`}
							aria-valuenow={Math.round(f.progress * 100)}
							aria-valuemin={0}
							aria-valuemax={100}
							className="absolute right-0 bottom-0 left-0 h-1 bg-bg/60"
						>
							<span
								className="block h-full bg-accent transition-[width] duration-150"
								style={{ width: `${Math.max(4, f.progress * 100)}%` }}
							/>
						</span>
					)}
					{f.status === "error" && f.isImage && f.preview && (
						<span className="absolute inset-0 bg-error/25" aria-hidden="true" />
					)}
					<span className="absolute top-1 right-1 flex gap-1">
						{f.status === "error" && !precheckFile(f.file) && (
							<button
								type="button"
								onClick={() => onRetry(f.key)}
								aria-label={`Retry uploading ${f.name}`}
								className="grid size-6 place-items-center rounded-full bg-bg/85 text-ink transition-colors hover:bg-bg"
							>
								<RotateIcon className="size-3.5" />
							</button>
						)}
						<button
							type="button"
							onClick={() => onRemove(f.key)}
							aria-label={`Remove ${f.name}`}
							className="grid size-6 place-items-center rounded-full bg-bg/85 text-ink transition-colors hover:bg-bg"
						>
							<XIcon className="size-3.5" />
						</button>
					</span>
				</li>
			))}
		</ul>
	);
}

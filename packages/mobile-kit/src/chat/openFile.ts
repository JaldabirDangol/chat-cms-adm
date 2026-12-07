/**
 * Opening a chat file (PDF, text, zip, …) on the phone: download it with the bearer header
 * into the app's private cache, then hand it to an app that can show it. A file opened
 * before is not downloaded again. `clearOpenedFiles` runs at sign-out.
 */
import type { Attachment } from "@lqz/chat-core/api/schemas";
import { Directory, File, Paths } from "expo-file-system";
import { attachmentSource, safeFileName } from "./attachments";

export type OpenFileResult = "opened" | "noApp" | "failed";

const folder = () => new Directory(Paths.cache, "chat-files");

export async function openFile(a: Attachment): Promise<OpenFileResult> {
	try {
		// One folder per attachment: two files may share a name.
		const dir = new Directory(folder(), a.id);
		dir.create({ intermediates: true, idempotent: true });
		const file = new File(dir, safeFileName(a.name));
		if (!file.exists || file.size !== a.size) {
			const { uri, headers } = attachmentSource(a);
			await File.downloadFileAsync(uri, file, { headers, idempotent: true });
		}
		const options = { mimeType: a.contentType };
		if (!(await file.canPreview(options))) return "noApp";
		await file.preview(options);
		return "opened";
	} catch {
		return "failed";
	}
}

/** Delete every file opened from a chat (they are private to the person signed in). */
export function clearOpenedFiles(): void {
	try {
		const dir = folder();
		if (dir.exists) dir.delete();
	} catch {
		// The system clears the cache when it needs space.
	}
}

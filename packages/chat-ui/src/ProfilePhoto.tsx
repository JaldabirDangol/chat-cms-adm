import { isApiError } from "@lqz/chat-core/api/client";
import { removeAvatar, uploadAvatar } from "@lqz/chat-core/api/endpoints";
import type { User } from "@lqz/chat-core/api/schemas";
import { chatKeys } from "@lqz/chat-core/chat/queries";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Avatar } from "./Avatar";
import { AvatarImageError, prepareAvatar } from "./avatarImage";

/**
 * The signed-in user's picture with "Change photo" and, for an uploaded
 * picture, "Remove photo" (docs/api/profile-v1.md). The picture is cropped
 * and resized in the browser first. On success the signed-in user is updated
 * in place and other queries refetch, so lists show the new picture.
 */
export function ProfilePhoto({
	user,
	avatarClassName = "size-12",
	children,
}: {
	user: User;
	avatarClassName?: string;
	/** Shown next to the picture (name, email…). */
	children?: React.ReactNode;
}) {
	const qc = useQueryClient();
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
	const [error, setError] = useState<string | null>(null);

	const done = (next: User) => {
		qc.setQueryData(chatKeys.me, next);
		void qc.invalidateQueries({
			predicate: (q) => q.queryKey[0] !== chatKeys.me[0],
		});
	};
	const fail = (e: unknown) =>
		setError(
			e instanceof AvatarImageError || (isApiError(e) && e.message)
				? (e as Error).message
				: "The picture couldn’t be saved. Please try again.",
		);

	const upload = async (file: File) => {
		setError(null);
		setBusy("upload");
		try {
			const blob = await prepareAvatar(file);
			const ext = blob.type === "image/webp" ? "webp" : "jpg";
			done(await uploadAvatar(blob, `avatar.${ext}`));
		} catch (e) {
			fail(e);
		} finally {
			setBusy(null);
		}
	};

	const remove = async () => {
		setError(null);
		setBusy("remove");
		try {
			done(await removeAvatar());
		} catch (e) {
			fail(e);
		} finally {
			setBusy(null);
		}
	};

	const link =
		"min-h-9 rounded-[4px] text-xs text-accent-2 hover:underline disabled:opacity-50 disabled:no-underline";

	return (
		<div>
			<div className="flex items-center gap-3">
				<button
					type="button"
					onClick={() => input.current?.click()}
					disabled={busy !== null}
					aria-label="Change profile photo"
					className="relative shrink-0 rounded-full disabled:cursor-wait"
				>
					<Avatar
						name={user.name}
						src={user.avatarUrl}
						className={avatarClassName}
					/>
					{busy !== null && (
						<span
							aria-hidden="true"
							className="absolute inset-0 grid place-items-center rounded-full bg-black/60"
						>
							<span className="size-4 animate-spin rounded-full border-2 border-ink-2 border-t-transparent" />
						</span>
					)}
				</button>
				<div className="min-w-0 flex-1">{children}</div>
			</div>
			<input
				ref={input}
				type="file"
				accept="image/*"
				tabIndex={-1}
				aria-hidden="true"
				className="sr-only"
				onChange={(e) => {
					const file = e.target.files?.[0];
					e.target.value = "";
					if (file) void upload(file);
				}}
			/>
			<div className="mt-1.5 flex flex-wrap items-center gap-x-4">
				<button
					type="button"
					onClick={() => input.current?.click()}
					disabled={busy !== null}
					className={link}
				>
					{busy === "upload" ? "Uploading…" : "Change photo"}
				</button>
				{user.customAvatar && (
					<button
						type="button"
						onClick={() => void remove()}
						disabled={busy !== null}
						className={link}
					>
						{busy === "remove" ? "Removing…" : "Remove photo"}
					</button>
				)}
			</div>
			<p aria-live="polite" className="text-xs text-error empty:hidden">
				{error}
			</p>
		</div>
	);
}

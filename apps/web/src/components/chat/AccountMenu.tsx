import type { User } from "@lqz/chat-core/api/schemas";
import { Avatar } from "@lqz/chat-ui/Avatar";
import { PayoutTagForm } from "@lqz/chat-ui/PayoutTagForm";
import { ProfilePhoto } from "@lqz/chat-ui/ProfilePhoto";
import { useOutsideClose } from "@lqz/chat-ui/popover";
import { useId, useState } from "react";

/** The signed-in customer: avatar opening identity + sign out (rail on desktop). */
export function AccountMenu({
	user,
	onSignOut,
	signingOut,
}: {
	user: User;
	onSignOut: () => void;
	signingOut: boolean;
}) {
	const [open, setOpen] = useState(false);
	const menuId = useId();
	const ref = useOutsideClose(open, () => setOpen(false));

	return (
		<div ref={ref} className="relative">
			<button
				type="button"
				aria-expanded={open}
				aria-controls={menuId}
				onClick={() => setOpen((v) => !v)}
				title={user.name}
				className="grid size-11 place-items-center rounded-md transition-colors hover:bg-surface"
			>
				<Avatar name={user.name} src={user.avatarUrl} className="size-8" />
				<span className="sr-only">Account menu</span>
			</button>
			<div
				id={menuId}
				hidden={!open}
				className="pop-in absolute bottom-0 left-full z-40 ml-2 w-72 rounded-md border border-line-strong bg-surface p-1.5 shadow-2xl shadow-black/40"
			>
				<div className="px-3 py-2.5">
					<p className="label mb-2.5">Signed in as</p>
					<ProfilePhoto user={user}>
						<p className="truncate text-sm text-ink">{user.name}</p>
						<p className="truncate text-xs text-ink-2">{user.email}</p>
					</ProfilePhoto>
				</div>
				<div className="my-1 h-px bg-line" />
				<details className="group px-3 py-1">
					<summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm text-ink">
						Payout tags
						<span aria-hidden="true" className="text-ink-2 group-open:rotate-180">
							▾
						</span>
					</summary>
					<div className="pt-2 pb-2">
						<PayoutTagForm userId={user.id} />
					</div>
				</details>
				<div className="my-1 h-px bg-line" />
				<button
					type="button"
					onClick={onSignOut}
					disabled={signingOut}
					className="flex min-h-11 w-full items-center rounded-[4px] px-3 text-left text-sm text-ink transition-colors hover:bg-bg-2 disabled:opacity-60"
				>
					{signingOut ? "Signing out…" : "Sign out"}
				</button>
			</div>
		</div>
	);
}

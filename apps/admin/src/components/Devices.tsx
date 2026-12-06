import { isApiError } from "@lqz/chat-core/api/client";
import { listMySessions, revokeSession } from "@lqz/chat-core/api/endpoints";
import { type DeviceSession, deviceLabel } from "@lqz/chat-core/api/schemas";
import { lastUsedLabel } from "@lqz/chat-core/chat/inbox";
import { chatKeys } from "@lqz/chat-core/chat/queries";
import { ConfirmDialog } from "@lqz/chat-ui/ConfirmDialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useInbox } from "./InboxProvider";

const errorText = (e: unknown) =>
	isApiError(e) && !e.isUnavailable
		? e.message
		: "Couldn’t reach the server. Try again.";

/**
 * Signed-in devices of this login (docs/api/profile-v1.md): a lost phone is
 * signed out from here. While the team shares one login, this lists every
 * team member's phones and browsers.
 */
export function DevicesSection() {
	const { user } = useInbox();
	const qc = useQueryClient();
	const headingId = useId();
	const key = ["inbox", user.id, "devices"] as const;
	const sessions = useQuery({
		queryKey: key,
		queryFn: ({ signal }) => listMySessions(signal),
	});
	const [confirm, setConfirm] = useState<DeviceSession | null>(null);
	const revoke = useMutation({
		mutationFn: (s: DeviceSession) => revokeSession(s.id),
		onSuccess: (_, s) => {
			setConfirm(null);
			if (s.current) {
				// Signed this browser out: back to the sign-in screen.
				qc.removeQueries({ queryKey: ["inbox"] });
				qc.setQueryData(chatKeys.me, null);
				return;
			}
			qc.setQueryData<DeviceSession[]>(key, (list) =>
				list?.filter((x) => x.id !== s.id),
			);
		},
	});
	const now = new Date();

	return (
		<section
			aria-labelledby={headingId}
			className="mt-8 border-b border-line pb-8"
		>
			<h2
				id={headingId}
				className="font-display text-xl font-bold tracking-tight"
			>
				Signed-in devices
			</h2>
			<p className="mt-2 max-w-[60ch] text-sm leading-relaxed text-ink-2">
				Every browser and phone signed in with this login. Sign out one you
				don’t recognise, or a lost phone. Changing the team password signs out
				all of them.
			</p>
			{sessions.isPending ? (
				<div aria-busy="true" className="skeleton mt-5 h-32 rounded-xl" />
			) : sessions.isError ? (
				<p role="alert" className="mt-5 text-sm text-ink-2">
					Couldn’t load the devices.{" "}
					<button
						type="button"
						onClick={() => void sessions.refetch()}
						className="min-h-11 text-accent-2 hover:underline"
					>
						Retry
					</button>
				</p>
			) : (
				<ul className="mt-5 divide-y divide-line border-y border-line">
					{sessions.data.map((s) => (
						<li key={s.id} className="flex items-center gap-4 py-3">
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm text-ink">
									{deviceLabel(s)}
									{s.current && (
										<span className="ml-2 text-xs text-accent-2">
											This browser
										</span>
									)}
								</p>
								<p className="mt-0.5 text-xs text-ink-2">
									{s.client === "mobile" ? "App" : "Web"} ·{" "}
									{lastUsedLabel(s.lastSeenAt, now)}
								</p>
							</div>
							<button
								type="button"
								onClick={() => {
									revoke.reset();
									setConfirm(s);
								}}
								className="inline-flex min-h-11 shrink-0 items-center rounded-md border border-line-strong px-3 text-sm text-ink hover:border-ink-2"
							>
								Sign out
							</button>
						</li>
					))}
				</ul>
			)}
			<ConfirmDialog
				open={confirm !== null}
				title={
					confirm?.current
						? "Sign out this browser?"
						: `Sign out ${confirm ? deviceLabel(confirm) : ""}?`
				}
				confirmLabel="Sign out"
				busy={revoke.isPending}
				error={revoke.isError ? errorText(revoke.error) : null}
				onConfirm={() => confirm && revoke.mutate(confirm)}
				onCancel={() => setConfirm(null)}
			>
				{confirm?.current
					? "You’ll need to sign in again here."
					: "That device is signed out right away and needs the password to sign in again."}
			</ConfirmDialog>
		</section>
	);
}

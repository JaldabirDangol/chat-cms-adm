import type { AgentRef } from "@lqz/chat-core/api/schemas";
import { Avatar } from "@lqz/chat-ui/Avatar";
import { CheckIcon, ChevronDownIcon, UserPlusIcon } from "@lqz/chat-ui/icons";
import { useOutsideClose } from "@lqz/chat-ui/popover";
import { useQuery } from "@tanstack/react-query";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { agentsQuery } from "#/lib/inboxQueries";
import { useInbox } from "./InboxProvider";

/**
 * Assignee dropdown: "Assign to me", every agent (with live online dots),
 * "Unassign". Arrow keys move between items; Escape closes.
 */
export function AssigneePicker({
	assignee,
	busy,
	onAssign,
}: {
	assignee: AgentRef | null;
	busy: boolean;
	onAssign: (agentId: string | null) => void;
}) {
	const { user } = useInbox();
	const [open, setOpen] = useState(false);
	const id = useId();
	const button = useRef<HTMLButtonElement>(null);
	const menu = useRef<HTMLDivElement>(null);
	const agents = useQuery({ ...agentsQuery(user.id), enabled: open });
	const close = (refocus: boolean) => {
		setOpen(false);
		if (refocus) button.current?.focus();
	};
	const ref = useOutsideClose(open, () => close(false));

	useEffect(() => {
		if (open)
			menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
	}, [open]);

	const choose = (agentId: string | null) => {
		close(true);
		if ((assignee?.id ?? null) !== agentId) onAssign(agentId);
	};

	const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
		const items = [
			...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ??
				[]),
		];
		const i = items.indexOf(document.activeElement as HTMLElement);
		let next: number | null = null;
		if (e.key === "ArrowDown") next = (i + 1) % items.length;
		else if (e.key === "ArrowUp") next = (i - 1 + items.length) % items.length;
		else if (e.key === "Home") next = 0;
		else if (e.key === "End") next = items.length - 1;
		else if (e.key === "Escape" || e.key === "Tab") {
			if (e.key === "Escape") e.preventDefault();
			close(e.key === "Escape");
			return;
		}
		if (next === null) return;
		e.preventDefault();
		items[next]?.focus();
	};

	const mine = assignee?.id === user.id;
	const label = assignee ? (mine ? "You" : assignee.name) : "Unassigned";
	const item =
		"flex min-h-11 w-full items-center gap-2.5 rounded-[4px] px-2.5 text-left text-sm text-ink transition-colors hover:bg-bg-2 focus:bg-bg-2 focus:outline-none";

	return (
		<div ref={ref} className="relative">
			<button
				ref={button}
				type="button"
				aria-haspopup="menu"
				aria-expanded={open}
				aria-controls={id}
				disabled={busy}
				onClick={() => setOpen((v) => !v)}
				title="Assignee (A assigns to me)"
				className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md text-sm text-ink transition-colors hover:bg-surface disabled:opacity-60 sm:border sm:border-line-strong sm:px-2.5 sm:hover:border-ink-2 sm:hover:bg-transparent"
			>
				{assignee ? (
					<Avatar
						name={assignee.name}
						src={assignee.avatarUrl}
						className="size-6 text-[0.5625rem]"
					/>
				) : (
					<UserPlusIcon className="size-4 text-ink-2" />
				)}
				<span className="sr-only">Assignee: </span>
				<span className="sr-only sm:not-sr-only sm:max-w-28 sm:truncate">
					{label}
				</span>
				<ChevronDownIcon className="hidden size-3.5 text-ink-2 sm:block" />
			</button>
			{open && (
				<div
					ref={menu}
					id={id}
					role="menu"
					aria-label="Assign conversation"
					tabIndex={-1}
					onKeyDown={onMenuKey}
					className="pop-in absolute top-full right-0 z-40 mt-2 w-64 rounded-md border border-line-strong bg-surface p-1.5 shadow-2xl shadow-black/50"
				>
					{!mine && (
						<button
							type="button"
							role="menuitem"
							onClick={() => choose(user.id)}
							className={item}
						>
							<UserPlusIcon className="size-4 text-accent" />
							Assign to me
							<kbd className="ml-auto tabular-nums text-[0.625rem] text-ink-2">
								A
							</kbd>
						</button>
					)}
					<p className="label px-2.5 pt-2.5 pb-1.5">Team</p>
					{agents.isPending ? (
						<p className="px-2.5 py-2 text-sm text-ink-2">Loading agents…</p>
					) : agents.isError ? (
						<p className="px-2.5 py-2 text-sm text-error">
							Couldn’t load the team.
						</p>
					) : (
						agents.data.map((a) => (
							<button
								key={a.id}
								type="button"
								role="menuitem"
								onClick={() => choose(a.id)}
								className={item}
							>
								<Avatar
									name={a.name}
									src={a.avatarUrl}
									className="size-6 text-[0.5625rem]"
									online={a.online}
								/>
								<span className="min-w-0 flex-1 truncate">
									{a.name}
									{a.id === user.id && (
										<span className="text-ink-2"> (you)</span>
									)}
								</span>
								<span className="sr-only">
									{a.online ? "online" : "offline"}
								</span>
								{assignee?.id === a.id && (
									<CheckIcon className="size-4 text-accent" />
								)}
							</button>
						))
					)}
					{assignee && (
						<>
							<div className="my-1 h-px bg-line" />
							<button
								type="button"
								role="menuitem"
								onClick={() => choose(null)}
								className={item}
							>
								Unassign
							</button>
						</>
					)}
				</div>
			)}
		</div>
	);
}

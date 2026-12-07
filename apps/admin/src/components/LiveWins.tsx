import { isApiError } from "@lqz/chat-core/api/client";
import {
	createLiveWin,
	deleteLiveWin,
	getSettings,
	listLiveWins,
	searchCustomers,
} from "@lqz/chat-core/api/endpoints";
import {
	type AgentLiveWin,
	LIVE_WIN_LIMITS,
	type LiveWinInput,
} from "@lqz/chat-core/api/schemas";
import { customerNamed } from "@lqz/chat-core/chat/liveWins";
import { Avatar } from "@lqz/chat-ui/Avatar";
import { ConfirmDialog } from "@lqz/chat-ui/ConfirmDialog";
import { TrashIcon } from "@lqz/chat-ui/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import { getGameNames } from "#/lib/games.functions";
import { inboxKeys } from "#/lib/inboxQueries";
import { mergeSuggestions } from "#/lib/liveWins";
import { useInbox } from "./InboxProvider";

const errorText = (e: unknown) =>
	isApiError(e) && !e.isUnavailable
		? e.message
		: "Couldn’t reach the server. Try again.";

const empty: LiveWinInput = { player: "", game: "", amount: "" };

/** Wins shown in the website's banner (docs/api/live-wins-v1.md). */
export function LiveWins() {
	const { user } = useInbox();
	const wins = useQuery({
		queryKey: inboxKeys.liveWins(user.id),
		queryFn: ({ signal }) => listLiveWins(signal),
	});
	const settings = useQuery({
		queryKey: inboxKeys.settings(user.id),
		queryFn: ({ signal }) => getSettings(signal),
	});

	return (
		<div className="pane-scroll min-h-0 flex-1 overflow-y-auto">
			<div className="enter mx-auto w-full max-w-3xl px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
				<header className="border-b border-line pb-6">
					<p className="label">Website</p>
					<h1 className="mt-2 font-display text-[clamp(1.75rem,3vw,2.25rem)] leading-tight font-bold tracking-tight">
						Live wins
					</h1>
					<p className="mt-2 max-w-[60ch] text-sm text-ink-2">
						Who won how much on which game. The newest 20 scroll in a banner
						across the website, and show in the customer app, while the banner
						is on.
					</p>
					{settings.data && (
						<p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
							<span
								className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
									settings.data.liveWinsBanner
										? "border-accent/50 bg-accent/10 text-accent"
										: "border-line text-ink-2"
								}`}
							>
								<span
									aria-hidden="true"
									className={`size-1.5 rounded-full ${settings.data.liveWinsBanner ? "bg-accent" : "bg-ink-2/60"}`}
								/>
								Banner {settings.data.liveWinsBanner ? "on" : "off"}
							</span>
							<Link
								to="/settings"
								search={(prev) => ({ view: prev.view ?? "all" })}
								className="text-accent-2 hover:underline"
							>
								Change in Settings
							</Link>
						</p>
					)}
				</header>

				<AddWin />

				<section aria-label="Wins" className="mt-10">
					{wins.isPending ? (
						<div aria-busy="true" className="skeleton h-48 rounded-xl" />
					) : wins.isError ? (
						<div
							role="alert"
							className="rounded-xl border border-line p-6 text-sm text-ink-2"
						>
							Couldn’t load the wins.{" "}
							<button
								type="button"
								onClick={() => void wins.refetch()}
								className="min-h-11 text-accent-2 hover:underline"
							>
								Retry
							</button>
						</div>
					) : wins.data.length === 0 ? (
						<p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-ink-2">
							No wins yet. Add the first one above.
						</p>
					) : (
						<WinList wins={wins.data} />
					)}
				</section>
			</div>
		</div>
	);
}

function AddWin() {
	const { user } = useInbox();
	const qc = useQueryClient();
	const [form, setForm] = useState<LiveWinInput>(empty);
	const headingId = useId();
	const playersId = useId();

	// Player suggestions: customers whose name or email matches what is typed.
	const [q, setQ] = useState("");
	useEffect(() => {
		const t = setTimeout(() => setQ(form.player.trim()), 250);
		return () => clearTimeout(t);
	}, [form.player]);
	const players = useQuery({
		queryKey: inboxKeys.customerSearch(user.id, q),
		queryFn: ({ signal }) => searchCustomers(q, signal),
		enabled: q !== "",
		staleTime: 30_000,
	});
	const names = mergeSuggestions(players.data?.map((c) => c.name) ?? [], []);

	// Game suggestions: the website's games (Mino), then games already used in wins.
	const gamesId = useId();
	const cmsGames = useQuery({
		queryKey: inboxKeys.gameNames(user.id),
		queryFn: () => getGameNames(),
		staleTime: 5 * 60_000,
	});
	const pastWins = useQuery({
		queryKey: inboxKeys.liveWins(user.id),
		queryFn: ({ signal }) => listLiveWins(signal),
	});
	const games = mergeSuggestions(
		cmsGames.data ?? [],
		pastWins.data?.map((w) => w.game) ?? [],
	);

	const player = customerNamed(form.player, players.data ?? []);
	const add = useMutation({
		mutationFn: createLiveWin,
		onSuccess: (win) => {
			qc.setQueryData<AgentLiveWin[]>(inboxKeys.liveWins(user.id), (old) => [
				win,
				...(old ?? []),
			]);
			setForm(empty);
		},
	});

	const ready =
		form.player.trim() !== "" &&
		form.game.trim() !== "" &&
		form.amount.trim() !== "";

	const field = (
		key: keyof LiveWinInput,
		label: string,
		placeholder: string,
		list?: string,
	) => (
		<label className="flex flex-col gap-1.5 text-sm">
			<span className="text-ink">{label}</span>
			<input
				value={form[key]}
				onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
				maxLength={LIVE_WIN_LIMITS[key]}
				placeholder={placeholder}
				list={list}
				autoComplete="off"
				required
				className="min-h-11 w-full rounded-lg border border-line-strong bg-bg px-3 text-ink placeholder:text-ink-2/60 focus:border-accent-2 focus:outline-none"
			/>
		</label>
	);

	return (
		<section aria-labelledby={headingId} className="mt-8">
			<h2
				id={headingId}
				className="font-display text-xl font-bold tracking-tight"
			>
				Add a win
			</h2>
			<form
				className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_0.8fr_auto] sm:items-end"
				onSubmit={(e) => {
					e.preventDefault();
					if (ready && !add.isPending) {
						add.mutate({ ...form, customerId: player?.id ?? null });
					}
				}}
			>
				{field("player", "Player", "Search or type a name", playersId)}
				<datalist id={playersId}>
					{names.map((n) => (
						<option key={n} value={n} />
					))}
				</datalist>
				{field("game", "Game", "Search or type a game", gamesId)}
				<datalist id={gamesId}>
					{games.map((g) => (
						<option key={g} value={g} />
					))}
				</datalist>
				{field("amount", "Amount", "e.g. Rs 5,000")}
				<button
					type="submit"
					disabled={!ready || add.isPending}
					className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-5 text-sm font-semibold text-bg hover:bg-accent-hi disabled:opacity-50"
				>
					{add.isPending ? "Adding…" : "Add"}
				</button>
			</form>
			<p className="mt-3 text-xs text-ink-2" aria-live="polite">
				{player
					? `${player.name} is a customer: their picture shows in the customer app.`
					: "Pick a customer from the list to show their picture in the customer app. A name you type yourself shows a letter."}
			</p>
			{add.isError && (
				<p
					role="alert"
					className="mt-4 rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-sm"
				>
					{errorText(add.error)}
				</p>
			)}
		</section>
	);
}

function WinList({ wins }: { wins: AgentLiveWin[] }) {
	const { user } = useInbox();
	const qc = useQueryClient();
	const [target, setTarget] = useState<AgentLiveWin | null>(null);

	const remove = useMutation({
		mutationFn: (id: string) => deleteLiveWin(id),
		onSuccess: (_, id) => {
			qc.setQueryData<AgentLiveWin[]>(inboxKeys.liveWins(user.id), (old) =>
				old?.filter((w) => w.id !== id),
			);
			setTarget(null);
		},
	});

	return (
		<>
			<ul className="stagger divide-y divide-line overflow-hidden rounded-xl border border-line">
				{wins.map((w) => (
					<li key={w.id} className="flex items-center gap-4 px-4 py-3">
						<Avatar name={w.player} src={w.avatarUrl} className="size-9" />
						<div className="min-w-0 flex-1">
							<p className="truncate text-sm">
								<span className="font-semibold text-ink">{w.player}</span>
								<span className="text-ink-2"> won </span>
								<span className="font-semibold text-accent">{w.amount}</span>
								<span className="text-ink-2"> on </span>
								<span className="text-ink">{w.game}</span>
							</p>
							<p className="mt-0.5 truncate text-xs text-ink-2">
								{new Date(w.createdAt).toLocaleString()}
								{w.createdBy && ` · added by ${w.createdBy.name}`}
							</p>
						</div>
						<button
							type="button"
							onClick={() => {
								remove.reset();
								setTarget(w);
							}}
							aria-label={`Delete ${w.player}’s win on ${w.game}`}
							className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-error/10 hover:text-error"
						>
							<TrashIcon />
						</button>
					</li>
				))}
			</ul>
			<ConfirmDialog
				open={target !== null}
				title="Delete this win?"
				confirmLabel="Delete"
				busy={remove.isPending}
				error={remove.isError ? errorText(remove.error) : null}
				onConfirm={() => target && remove.mutate(target.id)}
				onCancel={() => setTarget(null)}
			>
				{target && (
					<>
						{target.player} won {target.amount} on {target.game}. It leaves the
						website and the customer app.
					</>
				)}
			</ConfirmDialog>
		</>
	);
}

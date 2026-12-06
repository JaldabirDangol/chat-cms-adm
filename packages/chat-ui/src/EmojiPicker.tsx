import {
	type KeyboardEvent,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	EMOJI_CATEGORIES,
	gridMove,
	parseRecent,
	pushRecent,
	RECENT_EMOJI_KEY,
} from "./emoji";

const COLUMNS = 8;

function loadRecent(): string[] {
	try {
		return parseRecent(window.localStorage.getItem(RECENT_EMOJI_KEY));
	} catch {
		return [];
	}
}

function saveRecent(list: string[]) {
	try {
		window.localStorage.setItem(RECENT_EMOJI_KEY, JSON.stringify(list));
	} catch {
		// Storage blocked: recents just won't persist.
	}
}

/**
 * Small emoji popover: category tabs (plus "Recent") over an 8-column grid.
 * Keyboard: ←/→ between tabs; arrows/Home/End inside the grid (roving
 * tabindex); Enter/Space picks; Escape is handled by the owner.
 */
export function EmojiPicker({
	id,
	onPick,
	autoFocus = false,
}: {
	id: string;
	onPick: (emoji: string) => void;
	autoFocus?: boolean;
}) {
	const [recent, setRecent] = useState<string[]>([]);
	useEffect(() => setRecent(loadRecent()), []);

	const tabs = useMemo(
		() =>
			recent.length > 0
				? [
						{ id: "recent", label: "Recent", emoji: recent },
						...EMOJI_CATEGORIES,
					]
				: [...EMOJI_CATEGORIES],
		[recent],
	);
	const [tabId, setTabId] = useState<string>(EMOJI_CATEGORIES[0]?.id ?? "");
	const tab = tabs.find((t) => t.id === tabId) ?? tabs[0];
	const [active, setActive] = useState(0);
	const cells = useRef<(HTMLButtonElement | null)[]>([]);
	const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
	const baseId = useId();

	// biome-ignore lint/correctness/useExhaustiveDependencies: focus once on open
	useEffect(() => {
		if (autoFocus) cells.current[0]?.focus();
	}, []);

	const pick = (emoji: string) => {
		const next = pushRecent(recent, emoji);
		saveRecent(next);
		// Keep the tab row stable: "Recent" appears the next time it opens.
		if (recent.length > 0) setRecent(next);
		onPick(emoji);
	};

	const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
		const count = tab?.emoji.length ?? 0;
		const next = gridMove(e.key, active, count, COLUMNS);
		if (next === null) return;
		e.preventDefault();
		setActive(next);
		cells.current[next]?.focus();
	};

	const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
		const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		if (!delta) return;
		e.preventDefault();
		const nextIndex = (index + delta + tabs.length) % tabs.length;
		const next = tabs[nextIndex];
		if (!next) return;
		setTabId(next.id);
		setActive(0);
		tabRefs.current[nextIndex]?.focus();
	};

	return (
		<div
			id={id}
			role="dialog"
			aria-label="Emoji"
			className="pop-in w-[min(22rem,calc(100vw-1.5rem))] rounded-lg border border-line-strong bg-surface p-2 shadow-2xl shadow-black/50"
		>
			<div
				role="tablist"
				aria-label="Emoji categories"
				className="flex gap-0.5 overflow-x-auto border-b border-line pb-1.5"
			>
				{tabs.map((t, i) => {
					const selected = t.id === tab?.id;
					return (
						<button
							key={t.id}
							ref={(el) => {
								tabRefs.current[i] = el;
							}}
							type="button"
							role="tab"
							id={`${baseId}-tab-${t.id}`}
							aria-selected={selected}
							aria-controls={`${baseId}-panel`}
							tabIndex={selected ? 0 : -1}
							onKeyDown={(e) => onTabKey(e, i)}
							onClick={() => {
								setTabId(t.id);
								setActive(0);
							}}
							className={`min-h-9 shrink-0 rounded-[4px] px-2 tabular-nums text-[0.6875rem] tracking-[0.04em] uppercase transition-colors ${selected ? "bg-bg-2 text-ink" : "text-ink-2 hover:text-ink"}`}
						>
							{t.label}
						</button>
					);
				})}
			</div>
			<div
				id={`${baseId}-panel`}
				role="tabpanel"
				aria-labelledby={`${baseId}-tab-${tab?.id}`}
				onKeyDown={onGridKey}
				className="mt-1.5 grid grid-cols-8 gap-0.5"
			>
				{tab?.emoji.map((emoji, i) => (
					<button
						key={emoji}
						ref={(el) => {
							cells.current[i] = el;
						}}
						type="button"
						tabIndex={i === active ? 0 : -1}
						aria-label={emoji}
						onFocus={() => setActive(i)}
						onClick={() => pick(emoji)}
						className="grid aspect-square min-h-9 place-items-center rounded-[4px] text-[1.3rem] leading-none transition-[background-color,transform] duration-100 hover:bg-bg-2 active:scale-90"
					>
						{emoji}
					</button>
				))}
			</div>
		</div>
	);
}

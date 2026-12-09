import { useState } from "react";
import { Dashboard } from "./Dashboard";
import { Visitors } from "./Visitors";

const TABS = [
	{ key: "overview", label: "Overview" },
	{ key: "visitors", label: "Visitors" },
] as const;

/** Dashboard and website Visitors on one page, like the team app's Dashboard. */
export function DashboardPage() {
	const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("overview");
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div
				role="tablist"
				aria-label="Dashboard"
				className="flex shrink-0 border-b border-line px-4 sm:px-8"
			>
				{TABS.map((t) => {
					const on = t.key === tab;
					return (
						<button
							key={t.key}
							type="button"
							role="tab"
							aria-selected={on}
							onClick={() => setTab(t.key)}
							className={`-mb-px min-h-11 border-b-2 px-4 text-sm font-semibold transition-colors ${
								on
									? "border-accent text-accent"
									: "border-transparent text-ink-2 hover:text-ink"
							}`}
						>
							{t.label}
						</button>
					);
				})}
			</div>
			{tab === "overview" ? <Dashboard /> : <Visitors />}
		</div>
	);
}

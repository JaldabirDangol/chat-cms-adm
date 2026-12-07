import { parseQuietDays } from "@lqz/chat-core/chat/quiet";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { QuietPlayers } from "#/components/QuietPlayers";

const searchSchema = z.object({
	days: z.coerce.number().optional().catch(undefined),
});

export const Route = createFileRoute("/_inbox/quiet")({
	validateSearch: searchSchema,
	component: QuietRoute,
});

function QuietRoute() {
	const search = Route.useSearch();
	const navigate = useNavigate({ from: Route.fullPath });
	return (
		<QuietPlayers
			days={parseQuietDays(search.days)}
			onDaysChange={(days) =>
				void navigate({
					search: (prev) => ({ ...prev, days }),
					replace: true,
				})
			}
		/>
	);
}

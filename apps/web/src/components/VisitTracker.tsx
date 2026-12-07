import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { reportVisit } from "#/lib/visits/visits";

/** Counts page views for the team's Visitors page (docs/api/visitors-v1.md). Renders nothing. */
export function VisitTracker() {
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	useEffect(() => reportVisit(pathname), [pathname]);
	return null;
}

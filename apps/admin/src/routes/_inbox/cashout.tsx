import { createFileRoute } from "@tanstack/react-router";
import { CashoutPage } from "#/components/Cashout";

export const Route = createFileRoute("/_inbox/cashout")({
	component: CashoutPage,
});

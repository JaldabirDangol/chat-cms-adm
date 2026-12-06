import { createServerFn } from "@tanstack/react-start";
import { loadSite } from "./loaders";

/** Server function: runs only on the server, so the Mino token stays there. */
export const getSiteContent = createServerFn({ method: "GET" }).handler(() =>
	loadSite(),
);

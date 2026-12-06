import { createServerFn } from "@tanstack/react-start";
import { minoConfig } from "./mino";
import { createSiteLoader } from "./site";

const loadSite = createSiteLoader(() => minoConfig());

/** Server function: runs only on the server, so the Mino token stays there. */
export const getSiteContent = createServerFn({ method: "GET" }).handler(() =>
	loadSite(),
);

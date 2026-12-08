/**
 * The one set of Mino loaders this server uses — SERVER ONLY (imports the token config).
 * Shared by the server functions (pages) and the public JSON routes (/content/*.json),
 * so both see the same cache and the same last-good content. docs/api/cms-v1.md.
 */
import { createDownloadsLoader } from "../apps/downloads";
import { createGamesLoader } from "./games";
import { minoConfig } from "./mino";
import { createRulesLoader } from "./rules";
import { createSiteLoader } from "./site";

export const loadSite = createSiteLoader(() => minoConfig());
export const loadRules = createRulesLoader(() => minoConfig());
export const loadGames = createGamesLoader(() => minoConfig());
export const loadDownloads = createDownloadsLoader(() => minoConfig());
